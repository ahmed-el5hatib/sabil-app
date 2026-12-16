import type { DetailedHTMLProps, HTMLAttributes } from 'react'
import type { SaveResult } from '../../shared/ipc'
import type { SabilApi } from '../../preload/index'

declare global {
  interface Window {
    sabil: SabilApi & {
      shareImage?: (dataUrl: string, suggestedName: string) => Promise<SaveResult>
    }
  }

  namespace React.JSX {
    interface IntrinsicElements {
      webview: DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
        src?: string
        allowpopups?: string
        partition?: string
        httpreferrer?: string
      }
    }
  }
}

export {}
