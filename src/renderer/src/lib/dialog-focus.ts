/**
 * الحوارات: aria-modal + مصيدة تركيز واحدة لكل التطبيق.
 *
 * الحوارات كانت role="dialog" وبس: التركيز بيفضل على اللي وراها، والتاب
 * بيلف في الصفحة كلها، والقارئ مش عارف إن فيه حوار مفتوح. الحل هنا مركزي:
 * بنراقب أول [role="dialog"] في الصفحة، بنحط التركيز جواه، بنلف التاب
 * جواه، وبنرجّع التركيز لمكانه لما يتقفل.
 */
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function visible(node: HTMLElement): boolean {
  return node.offsetParent !== null || node.getClientRects().length > 0
}

function focusablesIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(visible)
}

export function installDialogFocusTrap(): () => void {
  let openDialog: HTMLElement | null = null
  let restoreTo: HTMLElement | null = null

  const sync = (): void => {
    const next = document.querySelector<HTMLElement>('[role="dialog"]')
    if (next === openDialog) return
    if (openDialog && !next) {
      restoreTo?.focus?.()
      restoreTo = null
    }
    openDialog = next
    if (next) {
      next.setAttribute('aria-modal', 'true')
      restoreTo = document.activeElement instanceof HTMLElement ? document.activeElement : null
      const items = focusablesIn(next)
      ;(items[0] ?? next).focus()
    }
  }

  const observer = new MutationObserver(sync)
  observer.observe(document.body, { childList: true, subtree: true })
  sync()

  const onKeyDown = (event: KeyboardEvent): void => {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')
    if (!dialog || event.key !== 'Tab') return
    const items = focusablesIn(dialog)
    if (items.length === 0) {
      event.preventDefault()
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    const active = document.activeElement
    if (event.shiftKey && (active === first || !dialog.contains(active))) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
      event.preventDefault()
      first.focus()
    }
  }

  document.addEventListener('keydown', onKeyDown, true)
  return () => {
    observer.disconnect()
    document.removeEventListener('keydown', onKeyDown, true)
  }
}
