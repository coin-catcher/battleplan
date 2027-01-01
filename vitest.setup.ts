/** Unit tests apply authoritative run completion immediately (no 3s settle wait). */
process.env.BATTLEPLAN_TEST_SETTLE_MS = '0';