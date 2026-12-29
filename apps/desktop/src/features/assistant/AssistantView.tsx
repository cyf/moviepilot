import { Plus, RefreshCw, Settings } from 'lucide-react'
import type { ReactNode } from 'react'
import type { AgentSessionPage, ModelProvider } from '@/shared/api/generated'
import type { TranslationKey } from '@/shared/i18n'
import { EmptyIllustration, MdBanner, MdButton, MdCard, MdCheckbox, MdSelect, MdTextField } from '@/shared/material'
import './assistant.css'

export type TranslateAssistant = (key: TranslationKey, params?: Record<string, string | number>) => string

export function ProviderField({
  providers,
  value,
  setValue,
  required,
  disabled,
  t,
}: {
  providers: ModelProvider[]
  value: string
  setValue: (value: string) => void
  required?: boolean
  disabled?: boolean
  t: TranslateAssistant
}) {
  return (
    <MdSelect
      label={t('assistantProvider')}
      value={value}
      required={required}
      disabled={disabled}
      onValueChange={setValue}
    >
      <option value="" disabled>
        {t('assistantChooseProvider')}
      </option>
      {providers.map(({ config }) => (
        <option key={config.id} value={config.id}>
          {config.name} · {config.model}
        </option>
      ))}
    </MdSelect>
  )
}

export function CreateConversation({
  busy,
  providers,
  provider,
  title,
  query,
  total,
  selectedCount,
  tools,
  setProvider,
  setTitle,
  setQuery,
  changeTool,
  submit,
  t,
}: {
  busy: boolean
  providers: ModelProvider[]
  provider: string
  title: string
  query: string
  total: number
  selectedCount: number
  tools: { id: string; label: string; readOnly: boolean; selected: boolean }[]
  setProvider: (value: string) => void
  setTitle: (value: string) => void
  setQuery: (value: string) => void
  changeTool: (name: string, checked: boolean) => void
  submit: () => void
  t: TranslateAssistant
}) {
  return (
    <form
      className="assistant-create"
      aria-label={t('assistantNewChat')}
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <fieldset disabled={busy}>
        <div className="assistant-form-fields">
          <ProviderField providers={providers} value={provider} setValue={setProvider} required t={t} />
          <MdTextField
            label={t('assistantChatTitle')}
            value={title}
            maxLength={120}
            placeholder={t('assistantDefaultTitle')}
            onValueChange={setTitle}
          />
        </div>
        <p className="assistant-muted">{t('assistantPrivacy')}</p>
        {!providers.length && <p className="assistant-muted">{t('assistantNoModels')}</p>}
        <details>
          <summary>{t('assistantAllowedTools')}</summary>
          <div className="assistant-tool-picker">
            <p className="assistant-muted">{t('assistantToolsHint')}</p>
            <MdTextField label={t('mcpFindTools')} type="search" value={query} onValueChange={setQuery} />
            <p className="assistant-muted">{t('mcpToolCount', { selected: selectedCount, total })}</p>
            <div className="assistant-tool-policy">
              {tools.map(({ id, label, readOnly, selected }) => (
                <MdCheckbox
                  key={id}
                  label={`${label} · ${t(readOnly ? 'mcpReadOnly' : 'mcpAction')}`}
                  checked={selected}
                  onChange={(checked) => changeTool(id, checked)}
                />
              ))}
            </div>
          </div>
        </details>
        <MdButton variant="filled" type="submit" disabled={!provider}>
          {t('assistantCreate')}
        </MdButton>
      </fieldset>
    </form>
  )
}

export function AssistantView({
  available,
  busy,
  error,
  listing,
  selected,
  createForm,
  conversation,
  toggleCreate,
  reload,
  settings,
  open,
  changePage,
  t,
}: {
  available: boolean
  busy: boolean
  error: string
  listing: AgentSessionPage
  selected: string
  createForm: ReactNode
  conversation: ReactNode
  toggleCreate: () => void
  reload: () => void
  settings: () => void
  open: (id: string) => void
  changePage: (page: number) => void
  t: TranslateAssistant
}) {
  return (
    <section className="assistant-panel" aria-label={t('assistant')}>
      <div className="assistant-toolbar">
        <MdButton
          variant="filled"
          icon={<Plus size={16} />}
          aria-expanded={!!createForm}
          disabled={!available || busy}
          onClick={toggleCreate}
        >
          {t('assistantNewChat')}
        </MdButton>
        <MdButton variant="tonal" icon={<RefreshCw size={16} />} disabled={!available || busy} onClick={reload}>
          {t('refresh')}
        </MdButton>
        <MdButton variant="text" icon={<Settings size={16} />} onClick={settings}>
          {t('assistantConfigureModels')}
        </MdButton>
      </div>
      {!available && <MdBanner tone="info">{t('assistantDesktop')}</MdBanner>}
      {error && <MdBanner tone="error">{error}</MdBanner>}
      {createForm}
      <div className="assistant-layout">
        <aside className="assistant-sessions" aria-label={t('assistantConversations')}>
          <h2>{t('assistantConversations')}</h2>
          {!listing.items.length && <p className="assistant-muted">{t('assistantNoChats')}</p>}
          {listing.items.map((chat) => (
            <button
              key={chat.id}
              type="button"
              className="assistant-session"
              aria-current={chat.id === selected ? 'true' : undefined}
              disabled={busy}
              onClick={() => open(chat.id)}
            >
              <span>
                <strong>{chat.title}</strong>
                <small>
                  {t(`assistantState_${chat.state}`)} · {chat.message_count}
                </small>
              </span>
            </button>
          ))}
          {listing.pages > 1 && (
            <nav className="assistant-toolbar" aria-label={t('assistantConversations')}>
              <MdButton
                variant="outlined"
                disabled={busy || listing.page <= 1}
                onClick={() => changePage(listing.page - 1)}
              >
                {t('assistantPrevious')}
              </MdButton>
              <span>
                {listing.page} / {listing.pages}
              </span>
              <MdButton
                variant="outlined"
                disabled={busy || listing.page >= listing.pages}
                onClick={() => changePage(listing.page + 1)}
              >
                {t('assistantNext')}
              </MdButton>
            </nav>
          )}
        </aside>
        {conversation ?? (
          <MdCard variant="outlined" padding="lg" className="assistant-empty">
            <EmptyIllustration kind="media" title={t('assistantWelcome')} description={t('assistantWelcomeHint')} />
          </MdCard>
        )}
      </div>
    </section>
  )
}
