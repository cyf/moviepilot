import { ChevronDown, ChevronUp, Link2 } from 'lucide-react'
import { useState } from 'react'
import type { TranslationKey } from '@/shared/i18n'
import { MdButton, MdCard, MdTextField } from '@/shared/material'
import './download-link.css'

export function DownloadLink({
  link,
  title,
  busy,
  changeLink,
  changeTitle,
  review,
  t,
}: {
  link: string
  title: string
  busy: boolean
  changeLink: (value: string) => void
  changeTitle: (value: string) => void
  review: () => void
  t: (key: TranslationKey) => string
}) {
  const [open, setOpen] = useState(false)

  return (
    <MdCard variant="outlined" padding="sm" className="download-link">
      <button
        type="button"
        className="download-link-toggle"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="download-link-heading">
          <Link2 size={18} aria-hidden="true" />
          <span>{t('downloadAddLink')}</span>
        </span>
        {open ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
      </button>
      {open ? (
        <form
          className="download-link-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (!busy && link.trim()) review()
          }}
        >
          <MdTextField
            label={t('downloadLink')}
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={link}
            maxLength={8192}
            disabled={busy}
            onValueChange={changeLink}
            required
          />
          <MdTextField
            label={t('downloadLinkTitle')}
            value={title}
            maxLength={500}
            disabled={busy}
            onValueChange={changeTitle}
          />
          <MdButton variant="filled" aria-haspopup="dialog" type="submit" disabled={busy || !link.trim()}>
            {t(busy ? 'working' : 'downloadReviewLink')}
          </MdButton>
        </form>
      ) : null}
    </MdCard>
  )
}
