import { GM } from "$";
import type { Template } from "../../templates/types";
import { getAnimation } from "../../templates/animation";
import {
    notificationSoundUrl,
    notificationsEnabled,
    soundEnabled,
} from "../state/settings.svelte";

const NOTIFICATION_TIMEOUT_MS = 10_000;

/** Plays the notification sound; tracks whether it is playing or failed. */
class SoundPlayer {
    playing = $state(false);
    error = $state("");

    async play(): Promise<void> {
        if (!notificationsEnabled.value || !soundEnabled.value || this.playing) {
            return;
        }

        this.playing = true;
        const audio = new Audio(notificationSoundUrl.value);

        try {
            await new Promise<void>((resolve, reject) => {
                audio.addEventListener("ended", () => resolve(), { once: true });
                audio.addEventListener(
                    "error",
                    () => reject(new Error("Audio playback failed")),
                    { once: true },
                );

                audio.play().catch(reject);
            });
        } catch (error) {
            this.error =
                "Could not play audio. Check the URL and browser permissions.";
            console.warn("[Ludwig] Audio playback failed:", error);
        } finally {
            this.playing = false;
        }
    }
}

export const soundPlayer = new SoundPlayer();

/** Desktop notification (plus sound), if the user has them enabled. */
function sendNotification(title: string, text: string): void {
    if (!notificationsEnabled.value) return;

    // Returns a promise in most managers but a control object in
    // Violentmonkey; Promise.resolve handles both.
    Promise.resolve(
        GM.notification({ title, text, timeout: NOTIFICATION_TIMEOUT_MS }),
    ).catch((error: unknown) =>
        console.warn("[Ludwig] Notification failed:", error),
    );

    if (soundEnabled.value) void soundPlayer.play();
}

export function notifyPixelReady(): void {
    sendNotification("Ludwig Canvas", "Your pixel is ready!");
}

export function notifyFrameChanged(template: Template, frameIndex: number): void {
    const frameCount = getAnimation(template)?.frameCount;
    if (!frameCount) return;

    sendNotification(
        "Ludwig Canvas · Template updated",
        `${template.name}: frame ${frameIndex + 1}/${frameCount}`,
    );
}
