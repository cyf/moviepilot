import { useId, useState } from 'react'
import type {
  FeishuRecipientType,
  NotificationChannel,
  NotificationChannelConfig,
  NotificationChannelKind,
  NotificationCredential,
} from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import {
  MdBanner,
  MdButton,
  MdCheckbox,
  MdDialog,
  MdSelect,
  MdSwitch,
  MdTextarea,
  MdTextField,
  type MdTextFieldProps,
} from '@/shared/material'

export type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string

const channelKinds = {
  desktop: { name: 'notificationDesktop', url: '', hint: 'notificationDesktopHint' },
  telegram: { name: 'Telegram', url: 'https://api.telegram.org', hint: 'notificationApiHint' },
  slack: { name: 'Slack', url: 'https://slack.com/api', hint: 'notificationApiHint' },
  discord: { name: 'Discord', url: 'https://discord.com/api/v10', hint: 'notificationApiHint' },
  qq: {
    name: 'notificationQq',
    url: 'https://api.sgroup.qq.com',
    hint: 'notificationQqHint',
    target: 'notificationQqTarget',
  },
  wechat: {
    name: 'notificationWechat',
    url: 'https://qyapi.weixin.qq.com',
    hint: 'notificationWechatHint',
    target: 'notificationWechatTarget',
    token: 'notificationWechatCorpId',
  },
  wechat_claw_bot: {
    name: 'notificationWechatClawBot',
    url: 'https://ilinkai.weixin.qq.com',
    hint: 'notificationWechatClawBotHint',
    target: 'notificationWechatClawBotTarget',
    token: 'notificationWechatClawBotToken',
  },
  ding_talk: { name: 'notificationDingTalk', url: '', hint: 'notificationDingTalkHint' },
  feishu: {
    name: 'notificationFeishu',
    url: 'https://open.feishu.cn',
    hint: 'notificationFeishuHint',
    target: 'notificationFeishuTarget',
  },
  synology_chat: {
    name: 'notificationSynology',
    url: '',
    hint: 'notificationSynologyHint',
    target: 'notificationSynologyTarget',
  },
  voce_chat: {
    name: 'notificationVoce',
    url: '',
    hint: 'notificationVoceHint',
    target: 'notificationVoceTarget',
    token: 'notificationApiKey',
  },
  web_push: {
    name: 'notificationWebPush',
    url: '',
    hint: 'notificationWebPushHint',
    target: 'notificationWebPushTarget',
    token: 'notificationWebPushVapid',
  },
  webhook: { name: 'notificationWebhook', url: '', hint: 'notificationWebhookHint' },
} satisfies Record<
  NotificationChannelKind,
  {
    name: TranslationKey | 'Telegram' | 'Slack' | 'Discord'
    url: string
    hint: TranslationKey
    target?: TranslationKey
    token?: TranslationKey
  }
>

export function channelName(kind: NotificationChannelKind, t: Translate) {
  const { name } = channelKinds[kind]
  return name === 'Telegram' || name === 'Slack' || name === 'Discord' ? name : t(name)
}

export const levelKeys = {
  info: 'statusInfo',
  success: 'statusSuccess',
  warning: 'statusWarning',
  error: 'statusError',
} as const
const levels = Object.keys(levelKeys) as (keyof typeof levelKeys)[]
const recipientTypes = {
  chat_id: 'notificationFeishuChatId',
  open_id: 'notificationFeishuOpenId',
  user_id: 'notificationFeishuUserId',
} as const
const emptyCredentials = { token: '', webhook_url: '', signing_secret: '', app_id: '', app_secret: '' }
const emptySecrets = {
  ...emptyCredentials,
  callbackToken: '',
  callbackKey: '',
  slackAppToken: '',
  discordReceive: false,
  clawbotReceive: false,
}
const defaultConfig: NotificationChannelConfig = {
  id: '',
  name: '',
  kind: 'desktop',
  endpoint: '',
  target: '',
  enabled: true,
  levels,
  timeout_seconds: 15,
  feishu_recipient_type: 'chat_id',
}

export function ChannelEditor({
  channel,
  saving,
  error,
  t,
  close,
  save,
}: {
  channel?: NotificationChannel
  saving: boolean
  error: string
  t: Translate
  close: () => void
  save: (config: NotificationChannelConfig, credential: NotificationCredential | null) => void
}) {
  const [draft, setDraft] = useState(() =>
    channel
      ? {
          ...channel.config,
          feishu_recipient_type: channel.config.feishu_recipient_type ?? 'chat_id',
        }
      : defaultConfig,
  )
  const [secrets, setSecrets] = useState(emptySecrets)
  const [clear, setClear] = useState(false)
  const [timeout, setTimeout] = useState(String(draft.timeout_seconds))
  const formId = useId()
  const kind = draft.kind
  const provider: { hint: TranslationKey; target?: TranslationKey; token?: TranslationKey } = channelKinds[kind]
  const usesApi = ['telegram', 'slack', 'discord', 'qq', 'wechat', 'wechat_claw_bot', 'feishu', 'voce_chat'].includes(
    kind,
  )
  const usesWebhook = ['webhook', 'ding_talk', 'synology_chat'].includes(kind)
  const usesToken = [
    'telegram',
    'slack',
    'discord',
    'synology_chat',
    'voce_chat',
    'wechat',
    'wechat_claw_bot',
    'web_push',
  ].includes(kind)
  const usesAppId = ['feishu', 'qq', 'wechat', 'wechat_claw_bot'].includes(kind)
  const editingSecrets = Object.values(secrets).some(Boolean)
  const replacing = editingSecrets && !clear
  const savedPlaceholder = channel?.credential_saved ? '••••••••' : undefined
  const title = t(draft.id ? 'notificationEdit' : 'notificationAdd')

  function update<K extends keyof NotificationChannelConfig>(key: K, value: NotificationChannelConfig[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  function changeKind(next: NotificationChannelKind) {
    setDraft((current) => ({
      ...current,
      kind: next,
      endpoint: channelKinds[next].url,
      target: next === 'web_push' ? 'browser' : '',
      feishu_recipient_type: 'chat_id',
    }))
    setSecrets(emptySecrets)
  }

  function textSecret(
    key: keyof typeof emptyCredentials | 'callbackToken' | 'callbackKey' | 'slackAppToken',
    maxLength: number,
    props: Partial<MdTextFieldProps> = {},
  ): Partial<MdTextFieldProps> {
    return {
      type: 'password',
      autoComplete: 'new-password',
      value: secrets[key],
      maxLength,
      disabled: clear,
      onValueChange: (value) => setSecrets((current) => ({ ...current, [key]: value })),
      ...props,
    }
  }

  function submit() {
    const credential = clear
      ? emptyCredentials
      : editingSecrets
        ? {
            token: secrets.token.trim(),
            webhook_url: secrets.webhook_url.trim(),
            signing_secret: secrets.signing_secret.trim(),
            app_id: secrets.app_id.trim(),
            app_secret: secrets.app_secret.trim(),
            ...(kind === 'discord' && secrets.discordReceive ? { discord_receive: true } : {}),
            ...(kind === 'wechat_claw_bot' && secrets.clawbotReceive ? { clawbot_receive: true } : {}),
            ...(kind === 'slack' && secrets.slackAppToken.trim()
              ? { slack_app_token: secrets.slackAppToken.trim() }
              : {}),
            ...(kind === 'wechat' && (secrets.callbackToken || secrets.callbackKey)
              ? {
                  wechat_callback: {
                    token: secrets.callbackToken.trim(),
                    encoding_aes_key: secrets.callbackKey.trim(),
                  },
                }
              : {}),
          }
        : null
    save({ ...draft, timeout_seconds: Number(timeout) }, credential)
  }

  return (
    <MdDialog
      open
      onClose={() => {
        if (!saving) close()
      }}
      title={title}
      closeLabel={t('close')}
      className="channel-dialog"
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault()
          if (!saving) submit()
        }}
      >
        <fieldset className="channel-fields" disabled={saving}>
          <div className="channel-fields-pair">
            <MdTextField
              label={t('notificationName')}
              required
              maxLength={160}
              value={draft.name}
              onValueChange={(value) => update('name', value)}
            />
            <MdSelect
              label={t('notificationKind')}
              value={kind}
              onValueChange={(value) => changeKind(value as NotificationChannelKind)}
            >
              {(Object.keys(channelKinds) as NotificationChannelKind[]).map((kind) => (
                <option key={kind} value={kind}>
                  {channelName(kind, t)}
                </option>
              ))}
            </MdSelect>
          </div>
          <p className="channel-hint">{t(provider.hint)}</p>
          {usesApi && (
            <MdTextField
              label={t('notificationApi')}
              type="url"
              required
              maxLength={2048}
              value={draft.endpoint}
              onValueChange={(value) => update('endpoint', value)}
            />
          )}
          {kind === 'feishu' && (
            <MdSelect
              label={t('notificationFeishuRecipientType')}
              value={draft.feishu_recipient_type}
              onValueChange={(value) => update('feishu_recipient_type', value as FeishuRecipientType)}
            >
              {(Object.keys(recipientTypes) as FeishuRecipientType[]).map((type) => (
                <option key={type} value={type}>
                  {t(recipientTypes[type])}
                </option>
              ))}
            </MdSelect>
          )}
          {(usesApi || kind === 'synology_chat' || kind === 'web_push') && (
            <MdTextField
              label={t(provider.target ?? 'notificationTarget')}
              maxLength={160}
              required={kind !== 'synology_chat' && kind !== 'wechat'}
              value={draft.target}
              onValueChange={(value) => update('target', value)}
            />
          )}
          {usesWebhook && (
            <MdTextField
              label={t('notificationWebhookUrl')}
              {...textSecret('webhook_url', 8192, { required: replacing, placeholder: savedPlaceholder })}
            />
          )}
          {kind === 'web_push' && (
            <MdTextarea
              label={t('notificationWebPushSubscription')}
              rows={4}
              autoComplete="off"
              disabled={clear}
              required={replacing}
              placeholder={savedPlaceholder}
              maxLength={8192}
              value={secrets.webhook_url}
              onValueChange={(value) => setSecrets((current) => ({ ...current, webhook_url: value }))}
            />
          )}
          {usesToken && (
            <MdTextField
              label={t(provider.token ?? 'notificationToken')}
              {...textSecret('token', 4096, { required: replacing, placeholder: savedPlaceholder })}
            />
          )}
          {kind === 'ding_talk' && (
            <MdTextField label={t('notificationSigningSecret')} {...textSecret('signing_secret', 4096)} />
          )}
          {usesAppId && (
            <MdTextField
              label={t('notificationAppId')}
              {...textSecret('app_id', 160, {
                type: 'text',
                autoComplete: 'off',
                required: replacing && kind !== 'wechat_claw_bot',
                placeholder: savedPlaceholder,
              })}
            />
          )}
          {usesAppId && kind !== 'wechat_claw_bot' && (
            <MdTextField
              label={t('notificationAppSecret')}
              {...textSecret('app_secret', 4096, { required: replacing, placeholder: savedPlaceholder })}
            />
          )}
          {kind === 'wechat' && (
            <>
              <MdTextField
                label={t('notificationWechatCallbackToken')}
                {...textSecret('callbackToken', 128, { required: !clear && !!secrets.callbackKey })}
              />
              <MdTextField
                label={t('notificationWechatAesKey')}
                {...textSecret('callbackKey', 43, { required: !clear && !!secrets.callbackToken })}
              />
            </>
          )}
          {kind === 'slack' && (
            <MdTextField label={t('notificationSlackAppToken')} {...textSecret('slackAppToken', 512)} />
          )}
          {kind === 'discord' && (
            <MdCheckbox
              label={t('notificationDiscordReceive')}
              disabled={clear}
              checked={secrets.discordReceive}
              onChange={(checked) => setSecrets((current) => ({ ...current, discordReceive: checked }))}
            />
          )}
          {kind === 'wechat_claw_bot' && (
            <MdCheckbox
              label={t('notificationClawbotReceive')}
              disabled={clear}
              checked={secrets.clawbotReceive}
              onChange={(checked) => setSecrets((current) => ({ ...current, clawbotReceive: checked }))}
            />
          )}
          {!!draft.id && (
            <MdCheckbox label={t('notificationClear')} checked={clear} onChange={(checked) => setClear(checked)} />
          )}
          {['ding_talk', 'feishu', 'synology_chat', 'qq', 'wechat', 'wechat_claw_bot'].includes(kind) && (
            <p className="channel-hint">{t('notificationCredentialSetHint')}</p>
          )}
          <fieldset className="channel-levels">
            <legend>{t('notificationLevels')}</legend>
            <div>
              {levels.map((level) => (
                <MdCheckbox
                  key={level}
                  label={t(levelKeys[level])}
                  checked={draft.levels.includes(level)}
                  onChange={(checked) =>
                    update(
                      'levels',
                      checked ? [...draft.levels, level] : draft.levels.filter((value) => value !== level),
                    )
                  }
                />
              ))}
            </div>
          </fieldset>
          <MdTextField
            label={t('notificationTimeout')}
            type="number"
            min={3}
            max={60}
            required
            value={timeout}
            onValueChange={setTimeout}
          />
          <MdSwitch
            label={t('notificationEnable')}
            checked={draft.enabled}
            onChange={(checked) => update('enabled', checked)}
          />
        </fieldset>
        {error && (
          <div className="modal-error">
            <MdBanner tone="error">{error}</MdBanner>
          </div>
        )}
        <div className="mp-dialog-actions">
          <MdButton type="button" variant="text" disabled={saving} onClick={close}>
            {t('cancel')}
          </MdButton>
          <MdButton type="submit" variant="filled" disabled={saving || !draft.levels.length}>
            {t(saving ? 'saving' : 'save')}
          </MdButton>
        </div>
      </form>
    </MdDialog>
  )
}
