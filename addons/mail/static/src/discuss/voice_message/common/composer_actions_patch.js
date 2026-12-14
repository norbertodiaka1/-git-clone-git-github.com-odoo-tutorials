import { registerComposerAction } from "@mail/core/common/composer_actions";
import { _t } from "@web/core/l10n/translation";

registerComposerAction("voice-start", {
    condition: ({ composer, voiceRecorder }) =>
        composer.targetThread?.channel &&
        voiceRecorder() &&
        !voiceRecorder().recording &&
        !composer.voiceAttachment,
    icon: "mic",
    name: _t("Voice Message"),
    onSelected: ({ voiceRecorder }) => voiceRecorder().onClick(),
    sequence: 10,
});
registerComposerAction("voice-typing", {
    condition: ({ composer, voiceTyping }) =>
        composer.targetThread?.channel && voiceTyping()?.isSupported,
    disabledCondition: ({ areAllActionsDisabled }) => areAllActionsDisabled(),
    icon: "mic",
    name: _t("Voice Typing"),
    onSelected: ({ voiceTyping }) => voiceTyping().start(),
    sequence: 9,
});
