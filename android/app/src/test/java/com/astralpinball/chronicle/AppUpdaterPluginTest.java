package com.astralpinball.chronicle;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class AppUpdaterPluginTest {

    @Test
    public void isTrustedHttpsUrl_acceptsOfficialGitHubHttpsHostsOnly() {
        assertTrue(
            AppUpdaterPlugin.isTrustedHttpsUrl(
                "https://github.com/wangyingxuan383-ai/arcane-ball-mage/releases/download/v7.2.2/arcane-ball-mage-v7.2.2-release.apk"
            )
        );
        assertTrue(
            AppUpdaterPlugin.isTrustedHttpsUrl(
                "https://objects.githubusercontent.com/github-production-release-asset-2e65be/12345"
            )
        );
        assertTrue(
            AppUpdaterPlugin.isTrustedHttpsUrl(
                "HTTPS://release-assets.githubusercontent.com/asset.apk"
            )
        );

        assertFalse(AppUpdaterPlugin.isTrustedHttpsUrl(null));
        assertFalse(AppUpdaterPlugin.isTrustedHttpsUrl(""));
        assertFalse(AppUpdaterPlugin.isTrustedHttpsUrl("http://github.com/wangyingxuan383-ai/arcane-ball-mage/releases/latest"));
        assertFalse(AppUpdaterPlugin.isTrustedHttpsUrl("https://evil.example.com/arcane-ball-mage.apk"));
        assertFalse(AppUpdaterPlugin.isTrustedHttpsUrl("https://evilgithub.com/arcane-ball-mage.apk"));
        assertFalse(AppUpdaterPlugin.isTrustedHttpsUrl("https://github.com.evil.org/arcane-ball-mage.apk"));
        assertFalse(AppUpdaterPlugin.isTrustedHttpsUrl("https://githubusercontent.com/arcane-ball-mage.apk"));
        assertFalse(AppUpdaterPlugin.isTrustedHttpsUrl("https://fakegithubusercontent.com/arcane-ball-mage.apk"));
        assertFalse(AppUpdaterPlugin.isTrustedHttpsUrl("https://github.com@evil.org/arcane-ball-mage.apk"));
    }

    @Test
    public void normalizeSha256_parsesDigestAndSidecarAndRejectsInvalidInputs() {
        String lowerHex = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        String upperHex = lowerHex.toUpperCase();

        assertEquals(lowerHex, AppUpdaterPlugin.normalizeSha256(lowerHex));
        assertEquals(lowerHex, AppUpdaterPlugin.normalizeSha256(upperHex));
        assertEquals(lowerHex, AppUpdaterPlugin.normalizeSha256("sha256:" + upperHex));
        assertEquals(lowerHex, AppUpdaterPlugin.normalizeSha256("SHA256:" + lowerHex));
        assertEquals(
            lowerHex,
            AppUpdaterPlugin.normalizeSha256(upperHex + "  arcane-ball-mage-v7.2.2-release.apk\n")
        );

        assertNull(AppUpdaterPlugin.normalizeSha256(null));
        assertNull(AppUpdaterPlugin.normalizeSha256(""));
        assertNull(AppUpdaterPlugin.normalizeSha256("not-a-valid-sha256"));
        assertNull(AppUpdaterPlugin.normalizeSha256(lowerHex.substring(0, 63)));
        assertNull(AppUpdaterPlugin.normalizeSha256(lowerHex + "a"));
    }

    @Test
    public void sanitizeApkFileName_stripsTraversalAndEnforcesApkBounds() {
        assertEquals(
            "arcane-ball-mage-v7.2.2-release.apk",
            AppUpdaterPlugin.sanitizeApkFileName("arcane-ball-mage-v7.2.2-release.apk")
        );
        assertEquals(
            "arcane-update.apk",
            AppUpdaterPlugin.sanitizeApkFileName("arcane-update")
        );

        String traversal = AppUpdaterPlugin.sanitizeApkFileName("../../etc/evil payload?.apk");
        assertFalse(traversal.contains("/"));
        assertFalse(traversal.contains("\\"));
        assertFalse(traversal.startsWith("."));
        assertTrue(traversal.endsWith(".apk"));

        assertEquals("arcane-ball-mage-update.apk", AppUpdaterPlugin.sanitizeApkFileName(null));
        assertEquals("arcane-ball-mage-update.apk", AppUpdaterPlugin.sanitizeApkFileName("   "));

        String overlong = "a".repeat(90) + ".apk";
        assertEquals("arcane-ball-mage-update.apk", AppUpdaterPlugin.sanitizeApkFileName(overlong));
    }
}
