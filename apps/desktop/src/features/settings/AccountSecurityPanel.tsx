import {
  Badge,
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Spinner,
} from '@fluentui/react-components'
import {
  ArrowSyncRegular,
  CheckmarkRegular,
  CopyRegular,
  KeyRegular,
  ShieldCheckmarkRegular,
  ShieldLockRegular,
} from '@fluentui/react-icons'
import { useEffect, useState } from 'react'
import { api, desktop, errorMessage } from '@/shared/api/client'
import type { AccountMfaSetup, AccountMfaStatus } from '@/shared/api/generated'
import { useTranslation } from '@/shared/i18n/useTranslation'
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
          <Spinner size="tiny" />
        ) : (
          <Badge appearance={status?.enabled ? 'filled' : 'outline'} color={status?.enabled ? 'success' : 'subtle'}>
            {badgeText}
          </Badge>
        )}
      </div>

      {error && (
        <MessageBar intent="error" role="alert">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}

      {status?.enabled && (
        <p className="account-security-secondary">
          {t('mfaRecoveryRemaining', { count: status.recovery_codes_remaining })}
        </p>
      )}

      <div className="account-security-actions">
        {!status?.enabled ? (
          <Button
            appearance="primary"
            icon={<ShieldCheckmarkRegular />}
            disabled={busy || loading}
            onClick={() => void startSetup()}
          >
            {t('mfaEnable')}
          </Button>
        ) : (
          <>
            <Button
              icon={<ArrowSyncRegular />}
              disabled={busy || loading}
              onClick={() => {
                setCode('')
                setDialogError('')
                setMode('regenerate')
              }}
            >
              {t('mfaRegenerate')}
            </Button>
            <Button
              appearance="subtle"
              icon={<ShieldLockRegular />}
              disabled={busy || loading}
              onClick={() => {
                setCode('')
                setDialogError('')
                setMode('disable')
              }}
            >
              {t('mfaDisable')}
            </Button>
          </>
        )}
      </div>

      <Dialog
        open={mode !== 'none'}
        modalType={busy ? 'alert' : 'modal'}
        onOpenChange={(_, data) => {
          if (!data.open) closeDialog()
        }}
      >
        <DialogSurface>
          <DialogBody>
            <DialogTitle>
              {mode === 'setup'
                ? t('mfaSetupTitle')
                : mode === 'recovery'
                  ? t('mfaRecoveryTitle')
                  : mode === 'regenerate'
                    ? t('mfaRegenerateTitle')
                    : t('mfaDisableTitle')}
            </DialogTitle>
            <DialogContent>
              <div className="account-security-dialog">
                {dialogError && (
                  <MessageBar intent="error" role="alert">
                    <MessageBarBody>{dialogError}</MessageBarBody>
                  </MessageBar>
                )}

                {mode === 'setup' && setup && (
                  <>
                    <p className="account-security-secondary">{t('mfaSetupHint')}</p>
                    <Field label={t('mfaProvisioningUri')}>
                      <div className="account-security-copy-row">
                        <Input value={setup.otpauth_uri} readOnly />
                        <Button
                          icon={copiedField === 'uri' ? <CheckmarkRegular /> : <CopyRegular />}
                          onClick={() => void copyText('uri', setup.otpauth_uri)}
                        >
                          {t(copiedField === 'uri' ? 'mfaCopied' : 'mfaCopy')}
                        </Button>
                      </div>
                    </Field>
                    <Field label={t('mfaManualSecret')}>
                      <div className="account-security-copy-row">
                        <Input value={setup.secret} readOnly />
                        <Button
                          icon={copiedField === 'secret' ? <CheckmarkRegular /> : <CopyRegular />}
                          onClick={() => void copyText('secret', setup.secret)}
                        >
                          {t(copiedField === 'secret' ? 'mfaCopied' : 'mfaCopy')}
                        </Button>
                      </div>
                    </Field>
                    <form
                      id="mfa-enable-form"
                      onSubmit={(event) => {
                        event.preventDefault()
                        void confirmEnable()
                      }}
                    >
                      <Field label={t('mfaVerificationCode')} required>
                        <Input
                          value={code}
                          placeholder={t('mfaVerificationPlaceholder')}
                          autoComplete="one-time-code"
                          onChange={(_, data) => setCode(data.value)}
                        />
                      </Field>
                    </form>
                  </>
                )}

                {mode === 'recovery' && (
                  <>
                    <MessageBar intent="warning">
                      <MessageBarBody>{t('mfaRecoveryWarning')}</MessageBarBody>
                    </MessageBar>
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
                    <Field label={t('mfaVerificationCode')} required>
                      <Input
                        value={code}
                        placeholder={t('mfaVerificationPlaceholder')}
                        autoComplete="one-time-code"
                        onChange={(_, data) => setCode(data.value)}
                      />
                    </Field>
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
                    <Field label={t('mfaVerificationCode')} required>
                      <Input
                        value={code}
                        placeholder={t('mfaDisableCodePlaceholder')}
                        autoComplete="one-time-code"
                        onChange={(_, data) => setCode(data.value)}
                      />
                    </Field>
                  </form>
                )}
              </div>
            </DialogContent>
            <DialogActions>
              {mode === 'setup' && (
                <>
                  <Button disabled={busy} onClick={closeDialog}>
                    {t('cancel')}
                  </Button>
                  <Button
                    type="submit"
                    form="mfa-enable-form"
                    appearance="primary"
                    icon={<KeyRegular />}
                    disabled={busy || !code.trim()}
                  >
                    {t('mfaVerifyEnable')}
                  </Button>
                </>
              )}
              {mode === 'recovery' && (
                <>
                  <Button
                    icon={copiedField === 'codes' ? <CheckmarkRegular /> : <CopyRegular />}
                    onClick={() => void copyText('codes', recoveryCodes.join('\n'))}
                  >
                    {t(copiedField === 'codes' ? 'mfaCopied' : 'mfaCopyAll')}
                  </Button>
                  <Button appearance="primary" onClick={closeDialog}>
                    {t('mfaDone')}
                  </Button>
                </>
              )}
              {mode === 'regenerate' && (
                <>
                  <Button disabled={busy} onClick={closeDialog}>
                    {t('cancel')}
                  </Button>
                  <Button type="submit" form="mfa-regenerate-form" appearance="primary" disabled={busy || !code.trim()}>
                    {t('mfaRegenerate')}
                  </Button>
                </>
              )}
              {mode === 'disable' && (
                <>
                  <Button disabled={busy} onClick={closeDialog}>
                    {t('cancel')}
                  </Button>
                  <Button type="submit" form="mfa-disable-form" appearance="primary" disabled={busy || !code.trim()}>
                    {t('mfaDisable')}
                  </Button>
                </>
              )}
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </section>
  )
}
