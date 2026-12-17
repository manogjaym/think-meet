package com.woongjin.thinkmeet.data

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class AppUpdateTest {
    @Test
    fun showsUpdatePromptOnlyWhenAppBuildIsLowerThanServerRelease() {
        val server = AppReleaseInfo(version = "2026.12.16.2", build = 2026121602, forceUpdate = false)

        val older = resolveAppUpdatePrompt("2026.12.16.1", 2026121601, server)
        assertNotNull(older)
        assertEquals("2026.12.16.1", older.currentVersion)
        assertEquals("2026.12.16.2", older.latestVersion)
        assertEquals(2026121602, older.latestBuild)
        assertFalse(older.forceUpdate)

        assertNull(resolveAppUpdatePrompt("2026.12.16.2", 2026121602, server))
        assertNull(resolveAppUpdatePrompt("2026.12.17.1", 2026121701, server))
        assertNull(resolveAppUpdatePrompt("2026.12.16.1", 2026121601, null))
    }

    @Test
    fun preservesForceUpdateFlagFromCapabilitiesResponse() {
        val release = AppReleaseInfo(version = "2026.12.17.1", build = 2026121701, forceUpdate = true)
        val capabilities = FeatureCapabilities.fromServer(
            CapabilitiesResponse(contractRevision = ContractProtocol.Revision, features = emptyMap(), release = release),
            platform = "android",
        )
        assertEquals(release, capabilities.release)

        val prompt = resolveAppUpdatePrompt("2026.12.16.1", 2026121601, capabilities.release)
        assertNotNull(prompt)
        assertTrue(prompt.forceUpdate)
    }
}
