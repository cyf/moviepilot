import { Check, Copy, KeyRound, RefreshCw, ShieldCheck, ShieldOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, desktop, errorMessage } from '@/shared/api/client'
import type { AccountMfaSetup, AccountMfaStatus } from '@/shared/api/generated'
import { useTranslation } from '@/shared/i18n/useTranslation'
import { MdBadge, MdBanner, MdButton, MdDialog, MdSpinner, MdTextField } from '@/shared/material'
import './account-security.css'

type MfaDialogMode = 'none' | 'setup' | 'recovery' | 'regenerate' | 'disable'

export function AccountSecurityPanel() {
  const { t } = useTranslation()
  const [status, setStatus] = useState<AccountMfaStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dialogError, setDialogError] = useState('')
  const [mode, setMode] = useState<MfaDialogMode>('none')
  const [setup, setSetup] = useState<AccountMfaSetup | null>(null)
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
  const [code, setCode] = useState('')
  const [copiedField, setCopiedField] = useState('')

  async function refresh() {
    if (!desktop) return
    setLoading(true)
    setError('')
    try {
      const next = await api({ type: 'account_mfa_status', args: { account_id: null } })
      setStatus(next)
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  function closeDialog() {
    if (busy) return
    setMode('none')
    setSetup(null)
    setRecoveryCodes([])
    setCode('')
    setDialogError('')
    setCopiedField('')
  }

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedField(key)
    } catch {
      // Clipboard may be unavailable in headless environments.
    }
  }

  async function startSetup() {
    setBusy(true)
    setError('')
    setDialogError('')
    try {
      const result = await api({
        type: 'begin_account_mfa_setup',
        args: { account_id: null, issuer: null },
      })
      setSetup(result)
      setCode('')
      setMode('setup')
      await refresh()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  async function confirmEnable() {
    setBusy(true)
    setDialogError('')
    try {
      const result = await api({
        type: 'enable_account_mfa',
        args: { account_id: null, code: code.trim() },
      })
      setSetup(null)
      setCode('')
      setRecoveryCodes(result.recovery_codes)
      setMode('recovery')
      await refresh()
    } catch (reason) {
      setDialogError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  async function confirmRegenerate() {
    setBusy(true)
    setDialogError('')
    try {
      const result = await api({
        type: 'regenerate_account_mfa_recovery_codes',
        args: { account_id: null, code: code.trim() },
      })
      setCode('')
      setRecoveryCodes(result.recovery_codes)
      setMode('recovery')
      await refresh()
    } catch (reason) {
      setDialogError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  async function confirmDisable() {
    setBusy(true)
    setDialogError('')
    try {
      await api({
        type: 'disable_account_mfa',
        args: { account_id: null, code: code.trim() },
      })
      closeDialog()
      await refresh()
    } catch (reason) {
      setDialogError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  if (!desktop) return null

  const badgeText = status?.enabled ? t('mfaEnabled') : status?.pending ? t('mfaPending') : t('mfaDisabled')

  return (
    <section className="account-security-panel" aria-label={t('mfaTitle')}>
      <div className="account-security-heading">
        <div>
          <h2>{t('mfaTitle')}</h2>
          <p className="account-security-secondary">{t('mfaSubtitle')}</p>
        </div>
        {loading ? (
          <MdSpinner aria-label={t('loading')} />
        ) : (
          <MdBadge tone={status?.enabled ? 'success' : 'neutral'} variant={status?.enabled ? 'filled' : 'outlined'}>
            {badgeText}
          </MdBadge>
        )}
      </div>

      {error && <MdBanner tone="error">{error}</MdBanner>}

      {status?.enabled && (
        <p className="account-security-secondary">
          {t('mfaRecoveryRemaining', { count: status.recovery_codes_remaining })}
        </p>
      )}

      <div className="account-security-actions">
        {!status?.enabled ? (
          <MdButton
            variant="filled"
            icon={<ShieldCheck size={16} />}
            disabled={busy || loading}
            onClick={() => void startSetup()}
          >
            {t('mfaEnable')}
          </MdButton>
        ) : (
          <>
            <MdButton
              variant="tonal"
              icon={<RefreshCw size={16} />}
              disabled={busy || loading}
              onClick={() => {
                setCode('')
                setDialogError('')
                setMode('regenerate')
              }}
            >
              {t('mfaRegenerate')}
            </MdButton>
            <MdButton
              variant="text"
              icon={<ShieldOff size={16} />}
              disabled={busy || loading}
              onClick={() => {
                setCode('')
                setDialogError('')
                setMode('disable')
              }}
            >
              {t('mfaDisable')}
            </MdButton>
          </>
        )}
      </div>

      <MdDialog
        open={mode !== 'none'}
        onClose={closeDialog}
        closeLabel={t('close')}
        title={
          mode === 'setup'
            ? t('mfaSetupTitle')
            : mode === 'recovery'
              ? t('mfaRecoveryTitle')
              : mode === 'regenerate'
                ? t('mfaRegenerateTitle')
                : t('mfaDisableTitle')
        }
        actions={
          <>
            {mode === 'setup' && (
              <>
                <MdButton variant="text" disabled={busy} onClick={closeDialog}>
                  {t('cancel')}
                </MdButton>
                <MdButton
                  type="button"
                  variant="filled"
                  icon={<KeyRound size={16} />}
                  disabled={busy || !code.trim()}
                  onClick={() => void confirmEnable()}
                >
                  {t('mfaVerifyEnable')}
                </MdButton>
              </>
            )}
            {mode === 'recovery' && (
              <>
                <MdButton
                  variant="tonal"
                  icon={copiedField === 'codes' ? <Check size={16} /> : <Copy size={16} />}
                  onClick={() => void copyText('codes', recoveryCodes.join('\n'))}
                >
                  {t(copiedField === 'codes' ? 'mfaCopied' : 'mfaCopyAll')}
                </MdButton>
                <MdButton variant="filled" onClick={closeDialog}>
                  {t('mfaDone')}
                </MdButton>
              </>
            )}
            {mode === 'regenerate' && (
              <>
                <MdButton variant="text" disabled={busy} onClick={closeDialog}>
                  {t('cancel')}
                </MdButton>
                <MdButton
                  type="button"
                  variant="filled"
                  disabled={busy || !code.trim()}
                  onClick={() => void confirmRegenerate()}
                >
                  {t('mfaRegenerate')}
                </MdButton>
              </>
            )}
            {mode === 'disable' && (
              <>
                <MdButton variant="text" disabled={busy} onClick={closeDialog}>
                  {t('cancel')}
                </MdButton>
                <MdButton
                  type="button"
                  variant="filled"
                  disabled={busy || !code.trim()}
                  onClick={() => void confirmDisable()}
                >
                  {t('mfaDisable')}
                </MdButton>
              </>
            )}
          </>
        }
      >
        <div className="account-security-dialog">
          {dialogError && <MdBanner tone="error">{dialogError}</MdBanner>}

          {mode === 'setup' && setup && (
            <>
              <p className="account-security-secondary">{t('mfaSetupHint')}</p>
              <div className="account-security-copy-row">
                <MdTextField label={t('mfaProvisioningUri')} value={setup.otpauth_uri} readOnly />
                <MdButton
                  variant="tonal"
                  icon={copiedField === 'uri' ? <Check size={16} /> : <Copy size={16} />}
                  onClick={() => void copyText('uri', setup.otpauth_uri)}
                >
                  {t(copiedField === 'uri' ? 'mfaCopied' : 'mfaCopy')}
                </MdButton>
              </div>
              <div className="account-security-copy-row">
                <MdTextField label={t('mfaManualSecret')} value={setup.secret} readOnly />
                <MdButton
                  variant="tonal"
                  icon={copiedField === 'secret' ? <Check size={16} /> : <Copy size={16} />}
                  onClick={() => void copyText('secret', setup.secret)}
                >
                  {t(copiedField === 'secret' ? 'mfaCopied' : 'mfaCopy')}
                </MdButton>
              </div>
              <form
                id="mfa-enable-form"
                onSubmit={(event) => {
                  event.preventDefault()
                  void confirmEnable()
                }}
              >
                <MdTextField
                  label={t('mfaVerificationCode')}
                  required
                  value={code}
                  placeholder={t('mfaVerificationPlaceholder')}
                  autoComplete="one-time-code"
                  onValueChange={setCode}
                />
              </form>
            </>
          )}

          {mode === 'recovery' && (
            <>
              <MdBanner tone="warning">{t('mfaRecoveryWarning')}</MdBanner>
              <div className="account-security-recovery-grid">
                {recoveryCodes.map((item) => (
                  <code key={item} className="account-security-recovery-code">
                    {item}
                  </code>
                ))}
              </div>
            </>
          )}

          {mode === 'regenerate' && (
            <form
              id="mfa-regenerate-form"
              onSubmit={(event) => {
                event.preventDefault()
                void confirmRegenerate()
              }}
            >
              <p className="account-security-secondary">{t('mfaRegenerateHint')}</p>
              <MdTextField
                label={t('mfaVerificationCode')}
                required
                value={code}
                placeholder={t('mfaVerificationPlaceholder')}
                autoComplete="one-time-code"
                onValueChange={setCode}
              />
            </form>
          )}

          {mode === 'disable' && (
            <form
              id="mfa-disable-form"
              onSubmit={(event) => {
                event.preventDefault()
                void confirmDisable()
              }}
            >
              <p className="account-security-secondary">{t('mfaDisableHint')}</p>
              <MdTextField
                label={t('mfaVerificationCode')}
                required
                value={code}
                placeholder={t('mfaDisableCodePlaceholder')}
                autoComplete="one-time-code"
                onValueChange={setCode}
              />
            </form>
          )}
        </div>
      </MdDialog>
    </section>
  )
}
