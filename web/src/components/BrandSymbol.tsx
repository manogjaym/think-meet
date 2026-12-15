import { brandPaths } from "../generated/design-vectors"
import { designContent } from "../generated/design-content"

/** Shared camera glyph; edit design/assets/vectors.json for both web and native. */
export function BrandSymbol({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      {brandPaths.map((d, index) => <path key={index} d={d} />)}
    </svg>
  )
}

/** ThinkMeet mark: the camera glyph on a rounded tile with the accent dot. `inverse` is the white tile used on the brand gradient. */
export function BrandMark({ size = 40, inverse = false }: { size?: number; inverse?: boolean }) {
  return (
    <span className={`brand-tile${inverse ? " is-inverse" : ""}`} style={{ width: size, height: size }} aria-hidden="true">
      <BrandSymbol size={Math.round(size * 0.58)} />
    </span>
  )
}

/** Mark and product name as shown in headers and the navigation rail. */
export function BrandLogo({ size = 40, hideName = false }: { size?: number; hideName?: boolean }) {
  return (
    <span className="brand-logo">
      <BrandMark size={size} />
      {!hideName && <strong className="brand-logo-name">{designContent.brandName}</strong>}
    </span>
  )
}
