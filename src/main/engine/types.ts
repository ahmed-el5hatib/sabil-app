export interface ProgressUpdate {
  downloaded: number
  total: number | null
  speed: number
  etaSeconds: number | null
  connections: number
}
