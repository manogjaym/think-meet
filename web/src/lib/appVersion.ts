declare const __APP_VERSION__: string | undefined
declare const __APP_BUILD__: number | undefined

export const APP_VERSION = typeof __APP_VERSION__ === "string" && __APP_VERSION__ ? __APP_VERSION__ : "dev"
export const APP_BUILD = typeof __APP_BUILD__ === "number" ? __APP_BUILD__ : 0
export const APP_VERSION_LABEL = `v${APP_VERSION}`
