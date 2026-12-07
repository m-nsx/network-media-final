/**
 * Vinyl Room Player Configuration
 * Centralizes playback timing, animation speeds, parallax, and disc defaults.
 */
window.PLAYER_CONFIG = {
    // Source folder & manifest
    discsDir: 'assets/discs/',
    manifestFile: 'assets/discs/list.json',
    defaultArtist: 'MNSX',

    // Audio & turntable physics
    playback: {
        defaultVolume: 80,          // Initial volume (0 - 100)
        seekStepSeconds: 5,         // ArrowLeft / ArrowRight seek step
        restingArmAngle: 100,       // Tonearm resting angle (deg)
        spinSpeedDegPerSec: 200,    // 33⅓ RPM = 200 deg/s
        minPlaybackRate: 0.25,      // Lowest pitch/rate during spin-up/down
        audioStartDelayMs: 0,       // Delay (ms) after needle drops before audio starts
        realTempoDelayMs: 0,        // Delay (ms) to reach 1.0x real tempo (0 = follows platter spin)
        platterAccel: 1.8,          // Platter spin-up smoothing factor
        platterDecel: 1.3,          // Platter spin-down smoothing factor
        armSpeed: {
            dropping: 3.2,
            playing: 14,
            paused: 5,
            returning: 3.2
        }
    },

    // Animation durations & delays (ms)
    animations: {
        pickFlyMs: 750,
        backdropFadeInMs: 500,
        openSleeveFrontMs: 750,
        openSleeveVinylMs: 950,
        takeDiscFlyMs: 1200,
        takeSleeveFlyMs: 850,
        takeSleeveDelayMs: 260,
        backdropFadeOutMs: 700,
        platterLandMs: 450,
        cancelVinylReturnMs: 750,
        cancelSleeveReturnMs: 800,
        ejectSleeveFlyMs: 850,
        ejectDiscFlyMs: 1100,
        ejectDiscDelayMs: 300,
        ejectVinylInMs: 850,
        ejectFrontBounceMs: 450,
        ejectShelfReturnMs: 850,
        scrollDurationMs: 650,
        toastDurationMs: 3400
    },

    // Centered sleeve parallax effect
    parallax: {
        enabled: true,
        perspectivePx: 900,
        maxTiltDeg: 10,
        layerShiftPx: 12
    },

    // Default cover art styles & color palettes (used when a disc has no custom cover image)
    artStyles: ['rings', 'waves', 'bars', 'sun', 'tri', 'grid', 'checker', 'halftone'],
    palettes: [
        { bg: '#2b2b2b', fg: '#c1c1bd', ac: '#ff4040', label: '#ff4040', ink: '#2b2b2b' },
        { bg: '#c1c1bd', fg: '#2b2b2b', ac: '#ff4040', label: '#2b2b2b', ink: '#c1c1bd' },
        { bg: '#ff4040', fg: '#2b2b2b', ac: '#c1c1bd', label: '#2b2b2b', ink: '#ff4040' },
        { bg: '#ecebe6', fg: '#2b2b2b', ac: '#ff4040', label: '#ff4040', ink: '#ecebe6' },
        { bg: '#2b2b2b', fg: '#ff4040', ac: '#ecebe6', label: '#ecebe6', ink: '#2b2b2b' },
        { bg: '#9e9d99', fg: '#2b2b2b', ac: '#ff4040', label: '#c1c1bd', ink: '#2b2b2b' }
    ]
};
