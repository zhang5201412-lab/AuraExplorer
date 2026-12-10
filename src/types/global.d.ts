import type { AuraApi } from '../types/ipc'

declare global {
  interface Window {
    aura: AuraApi
  }
}

export {}