use super::{Accounts, StoredAccount, ACCOUNTS};
use crate::{AppError, Result};
use chrono::Utc;
use hmac::{Hmac, KeyInit, Mac};
use percent_encoding::{utf8_percent_encode, NON_ALPHANUMERIC};
use rand::{rngs::SysRng, TryRng};
use serde::{Deserialize, Serialize};
use sha1::Sha1;
use sha2::{Digest, Sha256};
use uuid::Uuid;
use zeroize::{Zeroize, Zeroizing};

const MFA: &str = "account_mfa";
const TOTP_PERIOD_SECS: u64 = 30;
const TOTP_SKEW_STEPS: u64 = 1;
const SECRET_BYTES: usize = 20;
const RECOVERY_CODE_COUNT: usize = 8;
const RECOVERY_CODE_BYTES: usize = 8;
const DEFAULT_ISSUER: &str = "MoviePilot";
const BASE32_ALPHABET: &[u8; 32] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

#[derive(Clone, Default, Deserialize, Serialize)]
struct StoredMfa {
    enabled: bool,
    secret: Option<String>,
    pending_secret: Option<String>,
    recovery_code_hashes: Vec<String>,
    last_verified_step: Option<u64>,
}

impl Drop for StoredMfa {
    fn drop(&mut self) {
        if let Some(secret) = self.secret.as_mut() {
            secret.zeroize();
        }
        if let Some(pending) = self.pending_secret.as_mut() {
            pending.zeroize();
        }
        for hash in &mut self.recovery_code_hashes {
            hash.zeroize();
        }
    }
}

impl std::fmt::Debug for StoredMfa {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("StoredMfa")
            .field("enabled", &self.enabled)
            .field("has_secret", &self.secret.is_some())
            .field("has_pending_secret", &self.pending_secret.is_some())
            .field("recovery_codes_remaining", &self.recovery_code_hashes.len())
            .field("last_verified_step", &self.last_verified_step)
            .finish()
    }
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct MfaStatus {
    pub enabled: bool,
    pub pending: bool,
    pub recovery_codes_remaining: usize,
}

#[derive(Clone, Deserialize, Serialize)]
pub struct MfaSetup {
    pub secret: String,
    pub otpauth_uri: String,
}

impl std::fmt::Debug for MfaSetup {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("MfaSetup").finish_non_exhaustive()
    }
}

impl Drop for MfaSetup {
    fn drop(&mut self) {
        self.secret.zeroize();
        self.otpauth_uri.zeroize();
    }
}

#[derive(Clone, Deserialize, Serialize)]
pub struct MfaRecoveryCodes {
    pub recovery_codes: Vec<String>,
}

impl std::fmt::Debug for MfaRecoveryCodes {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("MfaRecoveryCodes")
            .field("count", &self.recovery_codes.len())
            .finish_non_exhaustive()
    }
}

impl Drop for MfaRecoveryCodes {
    fn drop(&mut self) {
        for code in &mut self.recovery_codes {
            code.zeroize();
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MfaVerificationMethod {
    Totp,
    RecoveryCode,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct MfaChallengeOutcome {
    pub verified: bool,
    pub method: MfaVerificationMethod,
    pub recovery_codes_remaining: usize,
}

impl Accounts<'_> {
    pub fn mfa_status(&self, account_id: Uuid) -> Result<MfaStatus> {
        self.require_account(account_id)?;
        let state = self
            .db
            .get::<StoredMfa>(MFA, &account_id.to_string())?
            .unwrap_or_default();
        Ok(MfaStatus {
            enabled: state.enabled,
            pending: state.pending_secret.is_some(),
            recovery_codes_remaining: state.recovery_code_hashes.len(),
        })
    }

    pub fn mfa_setup(&self, account_id: Uuid, issuer: Option<&str>) -> Result<MfaSetup> {
        let issuer = normalize_issuer(issuer)?;
        let mut raw_secret = Zeroizing::new([0u8; SECRET_BYTES]);
        SysRng
            .try_fill_bytes(&mut *raw_secret)
            .map_err(|_| AppError::new("mfa_generation", "Could not generate an MFA secret."))?;
        let secret = Zeroizing::new(base32_encode(&*raw_secret));
        let id = account_id.to_string();

        let username = self.db.write(|tx| {
            let record = tx
                .get::<StoredAccount>(ACCOUNTS, &id)?
                .ok_or_else(unknown_account)?;
            if !record.account.enabled {
                return Err(disabled_account());
            }
            let mut state = tx.get::<StoredMfa>(MFA, &id)?.unwrap_or_default();
            if state.enabled {
                return Err(already_enabled());
            }
            state.pending_secret = Some(secret.to_string());
            tx.put(MFA, &id, &state)?;
            tx.set_durable(true);
            Ok(record.account.username)
        })?;

        let otpauth_uri = build_otpauth_uri(&username, &issuer, &secret);
        Ok(MfaSetup {
            secret: secret.to_string(),
            otpauth_uri,
        })
    }

    pub fn mfa_enable(&self, account_id: Uuid, code: &str) -> Result<MfaRecoveryCodes> {
        self.mfa_enable_at(account_id, code, current_unix_seconds())
    }

    pub fn mfa_enable_at(
        &self,
        account_id: Uuid,
        code: &str,
        now_secs: u64,
    ) -> Result<MfaRecoveryCodes> {
        let id = account_id.to_string();
        let (codes, hashes) = generate_recovery_codes()?;

        self.db.write(|tx| {
            let record = tx
                .get::<StoredAccount>(ACCOUNTS, &id)?
                .ok_or_else(unknown_account)?;
            if !record.account.enabled {
                return Err(disabled_account());
            }
            let mut state = tx.get::<StoredMfa>(MFA, &id)?.unwrap_or_default();
            if state.enabled {
                return Err(already_enabled());
            }
            let pending = state.pending_secret.as_deref().ok_or_else(|| {
                AppError::new(
                    "mfa_not_initialized",
                    "Start MFA enrollment before verifying a code.",
                )
            })?;
            let step = verify_totp_at(pending, code, now_secs, None)?;
            state.secret = state.pending_secret.take();
            state.enabled = true;
            state.recovery_code_hashes = hashes.clone();
            state.last_verified_step = Some(step);
            tx.put(MFA, &id, &state)?;
            tx.set_durable(true);
            Ok(())
        })?;

        Ok(MfaRecoveryCodes {
            recovery_codes: codes,
        })
    }

    pub fn mfa_verify(&self, account_id: Uuid, code: &str) -> Result<MfaChallengeOutcome> {
        self.mfa_verify_at(account_id, code, current_unix_seconds())
    }

    pub fn mfa_verify_at(
        &self,
        account_id: Uuid,
        code: &str,
        now_secs: u64,
    ) -> Result<MfaChallengeOutcome> {
        let id = account_id.to_string();
        self.db.write(|tx| {
            let record = tx
                .get::<StoredAccount>(ACCOUNTS, &id)?
                .ok_or_else(unknown_account)?;
            if !record.account.enabled {
                return Err(disabled_account());
            }
            let mut state = tx
                .get::<StoredMfa>(MFA, &id)?
                .filter(|state| state.enabled)
                .ok_or_else(not_enabled)?;
            let outcome = verify_totp_or_recovery(&mut state, code, now_secs)?;
            tx.put(MFA, &id, &state)?;
            tx.set_durable(true);
            Ok(outcome)
        })
    }

    pub fn mfa_verify_recovery_code(
        &self,
        account_id: Uuid,
        code: &str,
    ) -> Result<MfaChallengeOutcome> {
        let id = account_id.to_string();
        self.db.write(|tx| {
            let record = tx
                .get::<StoredAccount>(ACCOUNTS, &id)?
                .ok_or_else(unknown_account)?;
            if !record.account.enabled {
                return Err(disabled_account());
            }
            let mut state = tx
                .get::<StoredMfa>(MFA, &id)?
                .filter(|state| state.enabled)
                .ok_or_else(not_enabled)?;
            consume_recovery_code(&mut state, code)?;
            tx.put(MFA, &id, &state)?;
            tx.set_durable(true);
            Ok(MfaChallengeOutcome {
                verified: true,
                method: MfaVerificationMethod::RecoveryCode,
                recovery_codes_remaining: state.recovery_code_hashes.len(),
            })
        })
    }

    pub fn mfa_regenerate_recovery_codes(
        &self,
        account_id: Uuid,
        code: &str,
    ) -> Result<MfaRecoveryCodes> {
        self.mfa_regenerate_recovery_codes_at(account_id, code, current_unix_seconds())
    }

    pub fn mfa_regenerate_recovery_codes_at(
        &self,
        account_id: Uuid,
        code: &str,
        now_secs: u64,
    ) -> Result<MfaRecoveryCodes> {
        let id = account_id.to_string();
        let (codes, hashes) = generate_recovery_codes()?;

        self.db.write(|tx| {
            let record = tx
                .get::<StoredAccount>(ACCOUNTS, &id)?
                .ok_or_else(unknown_account)?;
            if !record.account.enabled {
                return Err(disabled_account());
            }
            let mut state = tx
                .get::<StoredMfa>(MFA, &id)?
                .filter(|state| state.enabled)
                .ok_or_else(not_enabled)?;
            let secret = state.secret.as_deref().ok_or_else(not_enabled)?;
            let step = verify_totp_at(secret, code, now_secs, state.last_verified_step)?;
            state.last_verified_step = Some(step);
            state.recovery_code_hashes = hashes.clone();
            tx.put(MFA, &id, &state)?;
            tx.set_durable(true);
            Ok(())
        })?;

        Ok(MfaRecoveryCodes {
            recovery_codes: codes,
        })
    }

    pub fn mfa_disable(&self, account_id: Uuid, code: &str) -> Result<()> {
        self.mfa_disable_at(account_id, code, current_unix_seconds())
    }

    pub fn mfa_disable_at(&self, account_id: Uuid, code: &str, now_secs: u64) -> Result<()> {
        let id = account_id.to_string();
        self.db.write(|tx| {
            tx.get::<StoredAccount>(ACCOUNTS, &id)?
                .ok_or_else(unknown_account)?;
            let mut state = tx
                .get::<StoredMfa>(MFA, &id)?
                .filter(|state| state.enabled)
                .ok_or_else(not_enabled)?;
            verify_totp_or_recovery(&mut state, code, now_secs)?;
            tx.delete(MFA, &id)?;
            tx.set_durable(true);
            Ok(())
        })
    }

    fn require_account(&self, account_id: Uuid) -> Result<StoredAccount> {
        self.db
            .get::<StoredAccount>(ACCOUNTS, &account_id.to_string())?
            .ok_or_else(unknown_account)
    }
}

fn verify_totp_or_recovery(
    state: &mut StoredMfa,
    code: &str,
    now_secs: u64,
) -> Result<MfaChallengeOutcome> {
    let trimmed = code.trim();
    if is_six_digit_code(trimmed) {
        let secret = state.secret.as_deref().ok_or_else(not_enabled)?;
        let step = verify_totp_at(secret, trimmed, now_secs, state.last_verified_step)?;
        state.last_verified_step = Some(step);
        return Ok(MfaChallengeOutcome {
            verified: true,
            method: MfaVerificationMethod::Totp,
            recovery_codes_remaining: state.recovery_code_hashes.len(),
        });
    }

    consume_recovery_code(state, trimmed)?;
    Ok(MfaChallengeOutcome {
        verified: true,
        method: MfaVerificationMethod::RecoveryCode,
        recovery_codes_remaining: state.recovery_code_hashes.len(),
    })
}

fn consume_recovery_code(state: &mut StoredMfa, code: &str) -> Result<()> {
    let normalized = normalize_recovery_code(code).ok_or_else(invalid_code)?;
    let candidate_hash = Zeroizing::new(recovery_code_digest(&normalized));
    let mut matched_index = None;
    for (idx, stored_hash) in state.recovery_code_hashes.iter().enumerate() {
        if constant_time_eq(stored_hash.as_bytes(), candidate_hash.as_bytes()) {
            matched_index = Some(idx);
        }
    }
    let idx = matched_index.ok_or_else(invalid_code)?;
    let mut removed = state.recovery_code_hashes.remove(idx);
    removed.zeroize();
    Ok(())
}

pub fn generate_totp_at(secret_b32: &str, now_secs: u64) -> Result<String> {
    let secret = Zeroizing::new(base32_decode(secret_b32)?);
    totp_code(&secret, now_secs / TOTP_PERIOD_SECS)
}

fn verify_totp_at(
    secret_b32: &str,
    code: &str,
    now_secs: u64,
    last_verified_step: Option<u64>,
) -> Result<u64> {
    let trimmed = code.trim();
    if !is_six_digit_code(trimmed) {
        return Err(invalid_code());
    }
    let secret = Zeroizing::new(base32_decode(secret_b32)?);
    let current_step = now_secs / TOTP_PERIOD_SECS;
    let min_step = current_step.saturating_sub(TOTP_SKEW_STEPS);
    let max_step = current_step.saturating_add(TOTP_SKEW_STEPS);

    let mut matched_step = None;
    for step in min_step..=max_step {
        let expected = Zeroizing::new(totp_code(&secret, step)?);
        if constant_time_eq(expected.as_bytes(), trimmed.as_bytes()) {
            matched_step = Some(step);
        }
    }

    let step = matched_step.ok_or_else(invalid_code)?;
    if last_verified_step.is_some_and(|last| step <= last) {
        return Err(AppError::new(
            "mfa_code_replayed",
            "This verification code has already been used.",
        ));
    }
    Ok(step)
}

fn totp_code(secret_bytes: &[u8], step: u64) -> Result<String> {
    let mut mac = Hmac::<Sha1>::new_from_slice(secret_bytes)
        .map_err(|_| AppError::new("mfa_secret_invalid", "The MFA secret is invalid."))?;
    mac.update(&step.to_be_bytes());
    let digest = mac.finalize().into_bytes();
    let offset = (digest[19] & 0x0f) as usize;
    let binary = ((u32::from(digest[offset]) & 0x7f) << 24)
        | (u32::from(digest[offset + 1]) << 16)
        | (u32::from(digest[offset + 2]) << 8)
        | u32::from(digest[offset + 3]);
    let otp = binary % 1_000_000;
    Ok(format!("{otp:06}"))
}

fn generate_recovery_codes() -> Result<(Vec<String>, Vec<String>)> {
    let mut codes = Vec::with_capacity(RECOVERY_CODE_COUNT);
    let mut hashes = Vec::with_capacity(RECOVERY_CODE_COUNT);
    for _ in 0..RECOVERY_CODE_COUNT {
        let mut raw = Zeroizing::new([0u8; RECOVERY_CODE_BYTES]);
        SysRng
            .try_fill_bytes(&mut *raw)
            .map_err(|_| AppError::new("mfa_generation", "Could not generate recovery codes."))?;
        let hex_code = Zeroizing::new(hex::encode_upper(*raw));
        let formatted = format!(
            "{}-{}-{}-{}",
            &hex_code[0..4],
            &hex_code[4..8],
            &hex_code[8..12],
            &hex_code[12..16]
        );
        hashes.push(recovery_code_digest(&hex_code));
        codes.push(formatted);
    }
    Ok((codes, hashes))
}

fn normalize_recovery_code(code: &str) -> Option<Zeroizing<String>> {
    let cleaned: String = code
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .map(|c| c.to_ascii_uppercase())
        .collect();
    if cleaned.len() != RECOVERY_CODE_BYTES * 2 || !cleaned.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    Some(Zeroizing::new(cleaned))
}

fn recovery_code_digest(normalized: &str) -> String {
    hex::encode(Sha256::digest(normalized.as_bytes()))
}

fn build_otpauth_uri(username: &str, issuer: &str, secret_b32: &str) -> String {
    let label = format!("{issuer}:{username}");
    let encoded_label = utf8_percent_encode(&label, NON_ALPHANUMERIC).to_string();
    let encoded_issuer = utf8_percent_encode(issuer, NON_ALPHANUMERIC).to_string();
    format!(
        "otpauth://totp/{encoded_label}?secret={secret_b32}&issuer={encoded_issuer}&algorithm=SHA1&digits=6&period=30"
    )
}

fn normalize_issuer(issuer: Option<&str>) -> Result<String> {
    let trimmed = issuer.map(str::trim).unwrap_or(DEFAULT_ISSUER);
    let value = if trimmed.is_empty() {
        DEFAULT_ISSUER
    } else {
        trimmed
    };
    if value.len() > 64 || value.chars().any(|c| c.is_control() || c == ':') {
        return Err(AppError::new(
            "mfa_issuer_invalid",
            "Issuer must be at most 64 bytes without colons or control characters.",
        ));
    }
    Ok(value.to_owned())
}

fn base32_encode(input: &[u8]) -> String {
    let mut output = String::with_capacity((input.len() * 8).div_ceil(5));
    let mut buffer: u32 = 0;
    let mut bits_left: u8 = 0;
    for &byte in input {
        buffer = (buffer << 8) | u32::from(byte);
        bits_left += 8;
        while bits_left >= 5 {
            bits_left -= 5;
            let index = ((buffer >> bits_left) & 0x1f) as usize;
            output.push(BASE32_ALPHABET[index] as char);
        }
    }
    if bits_left > 0 {
        let index = ((buffer << (5 - bits_left)) & 0x1f) as usize;
        output.push(BASE32_ALPHABET[index] as char);
    }
    output
}

fn base32_decode(input: &str) -> Result<Vec<u8>> {
    let trimmed = input.trim().trim_end_matches('=');
    if trimmed.is_empty() {
        return Err(AppError::new(
            "mfa_secret_invalid",
            "The MFA secret is empty.",
        ));
    }
    let mut output = Vec::with_capacity((trimmed.len() * 5) / 8);
    let mut buffer: u32 = 0;
    let mut bits_left: u8 = 0;
    for byte in trimmed.bytes() {
        if byte.is_ascii_whitespace() {
            continue;
        }
        let val = match byte.to_ascii_uppercase() {
            b'A'..=b'Z' => byte.to_ascii_uppercase() - b'A',
            b'2'..=b'7' => byte - b'2' + 26,
            _ => {
                return Err(AppError::new(
                    "mfa_secret_invalid",
                    "The MFA secret contains invalid Base32 characters.",
                ))
            }
        };
        buffer = (buffer << 5) | u32::from(val);
        bits_left += 5;
        if bits_left >= 8 {
            bits_left -= 8;
            output.push(((buffer >> bits_left) & 0xff) as u8);
        }
    }
    if output.is_empty() {
        return Err(AppError::new(
            "mfa_secret_invalid",
            "The MFA secret is invalid.",
        ));
    }
    Ok(output)
}

fn is_six_digit_code(code: &str) -> bool {
    code.len() == 6 && code.bytes().all(|b| b.is_ascii_digit())
}

fn constant_time_eq(left: &[u8], right: &[u8]) -> bool {
    if left.len() != right.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&a, &b) in left.iter().zip(right.iter()) {
        diff |= a ^ b;
    }
    diff == 0
}

fn current_unix_seconds() -> u64 {
    Utc::now().timestamp().max(0) as u64
}

fn unknown_account() -> AppError {
    AppError::new("account_unknown", "The account does not exist.")
}

fn disabled_account() -> AppError {
    AppError::new("account_disabled", "The account is disabled.")
}

fn already_enabled() -> AppError {
    AppError::new(
        "mfa_already_enabled",
        "Multi-factor authentication is already enabled.",
    )
}

fn not_enabled() -> AppError {
    AppError::new(
        "mfa_not_enabled",
        "Multi-factor authentication is not enabled.",
    )
}

fn invalid_code() -> AppError {
    AppError::new("mfa_invalid_code", "The verification code is invalid.")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rfc6238_sha1_test_vectors() {
        // RFC 6238 Appendix B SHA-1 test secret: "12345678901234567890"
        let secret_b32 = base32_encode(b"12345678901234567890");
        assert_eq!(secret_b32, "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
        assert_eq!(base32_decode(&secret_b32).unwrap(), b"12345678901234567890");

        // Standard RFC 6238 8-digit vectors modulo 10^6 for 6-digit TOTP
        assert_eq!(generate_totp_at(&secret_b32, 59).unwrap(), "287082");
        assert_eq!(
            generate_totp_at(&secret_b32, 1_111_111_109).unwrap(),
            "081804"
        );
        assert_eq!(
            generate_totp_at(&secret_b32, 1_234_567_890).unwrap(),
            "005924"
        );
    }
}
