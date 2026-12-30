// Side-effect imports register all @material/web custom elements once.
import '@material/web/button/elevated-button.js'
import '@material/web/button/filled-button.js'
import '@material/web/button/filled-tonal-button.js'
import '@material/web/button/outlined-button.js'
import '@material/web/button/text-button.js'
import '@material/web/checkbox/checkbox.js'
import '@material/web/chips/assist-chip.js'
import '@material/web/chips/chip-set.js'
import '@material/web/chips/filter-chip.js'
import '@material/web/chips/input-chip.js'
import '@material/web/chips/suggestion-chip.js'
import '@material/web/dialog/dialog.js'
import '@material/web/divider/divider.js'
import '@material/web/elevation/elevation.js'
import '@material/web/fab/fab.js'
import '@material/web/field/filled-field.js'
import '@material/web/field/outlined-field.js'
import '@material/web/focus/md-focus-ring.js'
import '@material/web/icon/icon.js'
import '@material/web/iconbutton/filled-icon-button.js'
import '@material/web/iconbutton/filled-tonal-icon-button.js'
import '@material/web/iconbutton/icon-button.js'
import '@material/web/iconbutton/outlined-icon-button.js'
import '@material/web/list/list.js'
import '@material/web/list/list-item.js'
import '@material/web/menu/menu.js'
import '@material/web/menu/menu-item.js'
import '@material/web/progress/circular-progress.js'
import '@material/web/progress/linear-progress.js'
import '@material/web/radio/radio.js'
import '@material/web/ripple/ripple.js'
import '@material/web/slider/slider.js'
import '@material/web/switch/switch.js'
import '@material/web/tabs/primary-tab.js'
import '@material/web/tabs/secondary-tab.js'
import '@material/web/tabs/tabs.js'

import type { MdElevatedButton } from '@material/web/button/elevated-button.js'
import type { MdFilledButton } from '@material/web/button/filled-button.js'
import type { MdFilledTonalButton } from '@material/web/button/filled-tonal-button.js'
import type { MdOutlinedButton } from '@material/web/button/outlined-button.js'
import type { MdTextButton } from '@material/web/button/text-button.js'
import type { MdCheckbox } from '@material/web/checkbox/checkbox.js'
import type { MdAssistChip } from '@material/web/chips/assist-chip.js'
import type { MdChipSet } from '@material/web/chips/chip-set.js'
import type { MdFilterChip } from '@material/web/chips/filter-chip.js'
import type { MdInputChip } from '@material/web/chips/input-chip.js'
import type { MdSuggestionChip } from '@material/web/chips/suggestion-chip.js'
import type { MdDialog } from '@material/web/dialog/dialog.js'
import type { MdDivider } from '@material/web/divider/divider.js'
import type { MdElevation } from '@material/web/elevation/elevation.js'
import type { MdFab } from '@material/web/fab/fab.js'
import type { MdFilledField } from '@material/web/field/filled-field.js'
import type { MdOutlinedField } from '@material/web/field/outlined-field.js'
import type { MdFocusRing } from '@material/web/focus/md-focus-ring.js'
import type { MdIcon } from '@material/web/icon/icon.js'
import type { MdFilledIconButton } from '@material/web/iconbutton/filled-icon-button.js'
import type { MdFilledTonalIconButton } from '@material/web/iconbutton/filled-tonal-icon-button.js'
import type { MdIconButton } from '@material/web/iconbutton/icon-button.js'
import type { MdOutlinedIconButton } from '@material/web/iconbutton/outlined-icon-button.js'
import type { MdList } from '@material/web/list/list.js'
import type { MdListItem } from '@material/web/list/list-item.js'
import type { MdMenu } from '@material/web/menu/menu.js'
import type { MdMenuItem } from '@material/web/menu/menu-item.js'
import type { MdCircularProgress } from '@material/web/progress/circular-progress.js'
import type { MdLinearProgress } from '@material/web/progress/linear-progress.js'
import type { MdRadio } from '@material/web/radio/radio.js'
import type { MdRipple } from '@material/web/ripple/ripple.js'
import type { MdSlider } from '@material/web/slider/slider.js'
import type { MdSwitch } from '@material/web/switch/switch.js'
import type { MdPrimaryTab } from '@material/web/tabs/primary-tab.js'
import type { MdSecondaryTab } from '@material/web/tabs/secondary-tab.js'
import type { MdTabs } from '@material/web/tabs/tabs.js'
import type { DetailedHTMLProps, HTMLAttributes } from 'react'

type CustomElement<T extends HTMLElement, Extra = object> = DetailedHTMLProps<HTMLAttributes<T>, T> &
  Partial<Extra> & {
    class?: string
  }

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'md-filled-button': CustomElement<
        MdFilledButton,
        {
          disabled: boolean
          softDisabled: boolean
          href: string
          download: string
          target: string
          trailingIcon: boolean
          hasIcon: boolean
          type: 'button' | 'submit' | 'reset'
          name: string
          value: string
        }
      >
      'md-filled-tonal-button': CustomElement<
        MdFilledTonalButton,
        {
          disabled: boolean
          softDisabled: boolean
          href: string
          download: string
          target: string
          trailingIcon: boolean
          hasIcon: boolean
          type: 'button' | 'submit' | 'reset'
          name: string
          value: string
        }
      >
      'md-outlined-button': CustomElement<
        MdOutlinedButton,
        {
          disabled: boolean
          softDisabled: boolean
          href: string
          download: string
          target: string
          trailingIcon: boolean
          hasIcon: boolean
          type: 'button' | 'submit' | 'reset'
          name: string
          value: string
        }
      >
      'md-text-button': CustomElement<
        MdTextButton,
        {
          disabled: boolean
          softDisabled: boolean
          href: string
          download: string
          target: string
          trailingIcon: boolean
          hasIcon: boolean
          type: 'button' | 'submit' | 'reset'
          name: string
          value: string
        }
      >
      'md-elevated-button': CustomElement<
        MdElevatedButton,
        {
          disabled: boolean
          softDisabled: boolean
          href: string
          download: string
          target: string
          trailingIcon: boolean
          hasIcon: boolean
          type: 'button' | 'submit' | 'reset'
          name: string
          value: string
        }
      >
      'md-icon-button': CustomElement<
        MdIconButton,
        {
          disabled: boolean
          softDisabled: boolean
          selected: boolean
          toggle: boolean
          href: string
          target: string
          type: 'button' | 'submit' | 'reset'
        }
      >
      'md-filled-icon-button': CustomElement<
        MdFilledIconButton,
        {
          disabled: boolean
          softDisabled: boolean
          selected: boolean
          toggle: boolean
          href: string
          target: string
          type: 'button' | 'submit' | 'reset'
        }
      >
      'md-filled-tonal-icon-button': CustomElement<
        MdFilledTonalIconButton,
        {
          disabled: boolean
          softDisabled: boolean
          selected: boolean
          toggle: boolean
          href: string
          target: string
          type: 'button' | 'submit' | 'reset'
        }
      >
      'md-outlined-icon-button': CustomElement<
        MdOutlinedIconButton,
        {
          disabled: boolean
          softDisabled: boolean
          selected: boolean
          toggle: boolean
          href: string
          target: string
          type: 'button' | 'submit' | 'reset'
        }
      >
      'md-fab': CustomElement<
        MdFab,
        {
          variant: 'surface' | 'primary' | 'secondary' | 'tertiary'
          size: 'small' | 'medium' | 'large'
          label: string
          lowered: boolean
        }
      >
      'md-checkbox': CustomElement<
        MdCheckbox,
        {
          checked: boolean
          indeterminate: boolean
          disabled: boolean
          required: boolean
          name: string
          value: string
          'touch-target': 'wrapper' | 'none'
        }
      >
      'md-switch': CustomElement<
        MdSwitch,
        {
          selected: boolean
          disabled: boolean
          required: boolean
          icons: boolean
          showOnlySelectedIcon: boolean
          name: string
          value: string
        }
      >
      'md-slider': CustomElement<
        MdSlider,
        {
          min: number
          max: number
          step: number
          value: number
          valueStart: number
          valueEnd: number
          range: boolean
          ticks: boolean
          labeled: boolean
          disabled: boolean
          name: string
        }
      >
      'md-outlined-field': CustomElement<
        MdOutlinedField,
        {
          disabled: boolean
          error: boolean
          focused: boolean
          populated: boolean
          required: boolean
          resizable: boolean
          label: string
          supportingText: string
          errorText: string
          hasStart: boolean
          hasEnd: boolean
        }
      >
      'md-filled-field': CustomElement<
        MdFilledField,
        {
          disabled: boolean
          error: boolean
          focused: boolean
          populated: boolean
          required: boolean
          resizable: boolean
          label: string
          supportingText: string
          errorText: string
          hasStart: boolean
          hasEnd: boolean
        }
      >
      'md-radio': CustomElement<
        MdRadio,
        {
          checked: boolean
          disabled: boolean
          required: boolean
          name: string
          value: string
        }
      >
      'md-tabs': CustomElement<
        MdTabs,
        {
          activeTabIndex: number
          autoActivate: boolean
        }
      >
      'md-primary-tab': CustomElement<
        MdPrimaryTab,
        {
          active: boolean
          hasIcon: boolean
          iconOnly: boolean
          inlineIcon: boolean
        }
      >
      'md-secondary-tab': CustomElement<
        MdSecondaryTab,
        {
          active: boolean
          hasIcon: boolean
          iconOnly: boolean
        }
      >
      'md-chip-set': CustomElement<MdChipSet>
      'md-filter-chip': CustomElement<
        MdFilterChip,
        {
          label: string
          selected: boolean
          elevated: boolean
          removable: boolean
          disabled: boolean
          hasIcon: boolean
        }
      >
      'md-assist-chip': CustomElement<
        MdAssistChip,
        {
          label: string
          elevated: boolean
          disabled: boolean
          href: string
          target: string
          hasIcon: boolean
        }
      >
      'md-suggestion-chip': CustomElement<
        MdSuggestionChip,
        {
          label: string
          elevated: boolean
          disabled: boolean
          href: string
          target: string
          hasIcon: boolean
        }
      >
      'md-input-chip': CustomElement<
        MdInputChip,
        {
          label: string
          selected: boolean
          avatar: boolean
          removeOnly: boolean
          disabled: boolean
          hasIcon: boolean
        }
      >
      'md-linear-progress': CustomElement<
        MdLinearProgress,
        {
          value: number
          max: number
          buffer: number
          indeterminate: boolean
          fourColor: boolean
        }
      >
      'md-circular-progress': CustomElement<
        MdCircularProgress,
        {
          value: number
          max: number
          indeterminate: boolean
          fourColor: boolean
        }
      >
      'md-divider': CustomElement<
        MdDivider,
        {
          inset: boolean
          insetStart: boolean
          insetEnd: boolean
        }
      >
      'md-dialog': CustomElement<
        MdDialog,
        {
          open: boolean
          quick: boolean
          type: string
          returnValue: string
        }
      >
      'md-list': CustomElement<MdList>
      'md-list-item': CustomElement<
        MdListItem,
        {
          disabled: boolean
          type: 'text' | 'button' | 'link'
          href: string
          target: string
        }
      >
      'md-menu': CustomElement<
        MdMenu,
        {
          open: boolean
          anchor: string
          quick: boolean
          positioning: 'absolute' | 'fixed' | 'document' | 'popover'
        }
      >
      'md-menu-item': CustomElement<
        MdMenuItem,
        {
          disabled: boolean
          selected: boolean
          keepOpen: boolean
          type: 'menuitem' | 'option' | 'button' | 'link'
          href: string
          target: string
        }
      >
      'md-ripple': CustomElement<MdRipple, { disabled: boolean }>
      'md-elevation': CustomElement<MdElevation>
      'md-focus-ring': CustomElement<MdFocusRing, { inward: boolean }>
      'md-icon': CustomElement<MdIcon>
    }
  }
}

export function registerMaterialElements(): void {
  // Importing this module registers all @material/web custom elements.
}
