import {
    Component,
    onMounted,
    onPatched,
    onWillUnmount,
    proxy,
    signal,
    types,
    usePlugin,
    useProps,
    useScope,
} from "@odoo/owl";

import { _t } from "@web/core/l10n/translation";
import { NotificationPlugin } from "@web/core/notifications/notification_plugin";
import { user } from "@web/core/user";
import { delay } from "@web/core/utils/concurrency";

const SILENCE_TIMEOUT_MS = 10000;
const RECOGNITION_END_TIMEOUT_MS = 3000;

export class VoiceTyping extends Component {
    static template = "mail.VoiceTyping";

    props = useProps({
        state: types.object({
            finishing: types.boolean(),
            listening: types.boolean(),
            stop: types.function([]),
            tentativeTranscript: types.string(),
            transcript: types.string(),
        }),
    });
    stopRef = signal.ref(HTMLButtonElement);
    transcriptRef = signal.ref(HTMLDivElement);

    setup() {
        onMounted(() => this.stopRef()?.focus());
        onPatched(() => {
            const transcriptEl = this.transcriptRef();
            if (transcriptEl) {
                transcriptEl.scrollTop = transcriptEl.scrollHeight;
            }
        });
    }

    /** @param {KeyboardEvent} ev */
    onKeydown(ev) {
        if (ev.key === "Escape") {
            ev.preventDefault();
            ev.stopPropagation();
            this.props.state.stop();
        }
    }

    stopTitle() {
        return _t("Stop Voice Typing (%(keyboard_command)s)", { keyboard_command: "Enter" });
    }
}

/** @param {SpeechRecognitionErrorEvent|Error} [error] */
function getRecognitionErrorMessage(error, { hasTimedOut = false } = {}) {
    switch (error?.error) {
        case "audio-capture":
            return _t("The microphone could not be used.");
        case "not-allowed":
        case "service-not-allowed":
            return _t("Voice typing is not allowed in this browser.");
        case "network":
            return _t("The speech recognition service could not be reached.");
        case "language-not-supported":
            return _t("Your language is not supported by voice typing.");
    }
    if (error?.message) {
        return error.message;
    }
    return hasTimedOut
        ? _t("The speech recognition service did not answer.")
        : _t("No speech was detected.");
}

/**
 * @param {Object} params
 * @param {(text: string) => void} params.onText called with the text once voice typing stops
 */
export function useVoiceTyping({ onText }) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const scope = useScope();
    const notification = usePlugin(NotificationPlugin);
    /** @type {SpeechRecognition} */
    let recognition;
    /** @type {Promise<void>} */
    let recognitionEnded = Promise.resolve();
    /** @type {{ final: string, tentative: string }[]} */
    let transcripts = [];
    /** @type {SpeechRecognitionErrorEvent|Error|undefined} */
    let recognitionError;
    /** @type {number} */
    let silenceTimeout;

    const state = proxy({
        isSupported: Boolean(SpeechRecognition),
        listening: false,
        finishing: false,
        transcript: "",
        tentativeTranscript: "",
        start() {
            if (state.listening || state.finishing) {
                return;
            }
            transcripts = [];
            recognitionError = undefined;
            state.transcript = "";
            state.tentativeTranscript = "";
            state.listening = true;
            resetSilenceTimeout();
            startSession();
        },
        stop() {
            return finish();
        },
    });
    onWillUnmount(() => {
        clearTimeout(silenceTimeout);
        recognition?.abort();
        recognition = undefined;
    });

    async function finish({ notifyIfEmpty = false } = {}) {
        if (!state.listening) {
            return;
        }
        state.listening = false;
        state.finishing = true;
        clearTimeout(silenceTimeout);
        recognition?.stop();
        recognition = undefined;
        try {
            const hasTimedOut = await Promise.race([
                recognitionEnded.then(() => false),
                delay(RECOGNITION_END_TIMEOUT_MS).then(() => true),
            ]);
            if (scope.isDestroyed()) {
                return;
            }
            const text = joinTexts([state.transcript, state.tentativeTranscript]);
            if (text) {
                return onText(text);
            }
            if (notifyIfEmpty) {
                notification.add(getRecognitionErrorMessage(recognitionError, { hasTimedOut }), {
                    title: _t("Voice Typing"),
                    type: "warning",
                });
            }
        } finally {
            state.finishing = false;
        }
    }

    function startSession() {
        const session = new SpeechRecognition();
        const index = transcripts.push({ final: "", tentative: "" }) - 1;
        const { promise, resolve } = Promise.withResolvers();
        let hasFailed = false;
        session.lang = user.lang;
        session.continuous = true;
        session.interimResults = true;
        session.onresult = (ev) => {
            const results = Array.from(ev.results);
            transcripts[index] = {
                final: concatResults(results.filter((r) => r.isFinal)),
                tentative: concatResults(results.filter((r) => !r.isFinal)),
            };
            state.transcript = joinTexts(transcripts.map((t) => t.final));
            state.tentativeTranscript = joinTexts(transcripts.map((t) => t.tentative));
            resetSilenceTimeout();
        };
        session.onerror = (ev) => {
            recognitionError = ev;
            hasFailed = ev.error !== "no-speech";
        };
        session.onend = () => {
            resolve();
            if (recognition !== session) {
                return;
            }
            if (hasFailed) {
                finish({ notifyIfEmpty: true });
            } else {
                // The browser ends a session after a silence, even a continuous one.
                startSession();
            }
        };
        recognition = session;
        recognitionEnded = promise;
        try {
            session.start();
        } catch (error) {
            recognitionError = error;
            recognition = undefined;
            resolve();
            finish({ notifyIfEmpty: true });
        }
    }

    function resetSilenceTimeout() {
        clearTimeout(silenceTimeout);
        silenceTimeout = setTimeout(() => finish({ notifyIfEmpty: true }), SILENCE_TIMEOUT_MS);
    }

    function concatResults(results) {
        // Each result carries its own leading space, in the languages that use spaces.
        return joinTexts([results.map((r) => r[0].transcript).join("")]);
    }

    function joinTexts(texts) {
        return texts.join(" ").replace(/\s+/g, " ").trim();
    }

    return state;
}
