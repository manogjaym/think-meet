package com.woongjin.thinkmeet.data

import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.TimeMark
import kotlin.time.TimeSource

internal const val CapabilityRefreshMillis = 120_000L
/**
 * Refresh well before the cached answer expires. Refreshing exactly at expiry briefly dropped to the baseline
 * features while the request was in flight, which ended an active or pending mirroring session every 2 minutes.
 */
internal const val CapabilityRefreshIntervalMillis = CapabilityRefreshMillis / 2

/** Server capability data is advisory; every mutation still relies on server authorization. */
enum class CapabilitySource { Baseline, Server, Unavailable }

/** Update notice shown when this app's build number is lower than the server's latest release. */
data class AppUpdatePrompt(
    val currentVersion: String,
    val latestVersion: String,
    val latestBuild: Int,
    val forceUpdate: Boolean,
)

internal fun resolveAppUpdatePrompt(currentVersion: String, currentBuild: Int, release: AppReleaseInfo?): AppUpdatePrompt? {
    if (release == null || currentBuild >= release.build) return null
    return AppUpdatePrompt(
        currentVersion = currentVersion,
        latestVersion = release.version,
        latestBuild = release.build,
        forceUpdate = release.forceUpdate,
    )
}

@ConsistentCopyVisibility
data class FeatureCapabilities internal constructor(
    val contractRevision: Int?,
    val source: CapabilitySource,
    private val enabledFeatures: Set<String>,
    private val baselineFeatures: Set<String>,
    private val deniedBaselineFeatures: Set<String> = emptySet(),
    private val expiresAt: TimeMark? = null,
    val release: AppReleaseInfo? = null,
) {
    fun supports(feature: String): Boolean =
        ContractProtocol.isKnownFeature(feature) && feature in
            (if (expired()) baselineFeatures else enabledFeatures)

    internal fun expired(): Boolean = expiresAt?.hasPassedNow() == true
    internal fun baselineDenials(): Set<String> = deniedBaselineFeatures
    internal fun unavailable(platform: String): FeatureCapabilities = baseline(platform, unavailable = true, denied = deniedBaselineFeatures)

    internal companion object {
        fun baseline(platform: String, unavailable: Boolean = false, denied: Set<String> = emptySet()): FeatureCapabilities {
            val baseline = ContractProtocol.baselineFeatureIds(platform)
            val blocked = denied.intersect(baseline)
            val allowed = baseline - blocked
            return FeatureCapabilities(
                contractRevision = null,
                source = if (unavailable) CapabilitySource.Unavailable else CapabilitySource.Baseline,
                enabledFeatures = allowed,
                baselineFeatures = allowed,
                deniedBaselineFeatures = blocked,
            )
        }

        fun fromServer(response: CapabilitiesResponse, platform: String, previousDenials: Set<String> = emptySet()): FeatureCapabilities {
            val baseline = ContractProtocol.baselineFeatureIds(platform)
            val blocked = baseline.filterTo(mutableSetOf()) { id ->
                when (response.features[id]) {
                    true -> false
                    false -> true
                    null -> id in previousDenials
                }
            }
            return FeatureCapabilities(
                contractRevision = response.contractRevision,
                source = CapabilitySource.Server,
                enabledFeatures = response.features.asSequence()
                    .filter { (id, enabled) -> enabled && ContractProtocol.Features.any { feature ->
                        feature.id == id && platform in feature.platforms &&
                            feature.requiresRevision <= ContractProtocol.Revision &&
                            feature.requiresRevision <= response.contractRevision &&
                            feature.defaultEnabled && feature.stage != "planned"
                    } }
                    .map { it.key }.toSet(),
                baselineFeatures = baseline - blocked,
                deniedBaselineFeatures = blocked,
                expiresAt = TimeSource.Monotonic.markNow() + CapabilityRefreshMillis.milliseconds,
                release = response.release,
            )
        }
    }
}
