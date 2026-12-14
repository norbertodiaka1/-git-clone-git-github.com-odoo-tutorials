import { Composer } from "@mail/core/common/composer";
import { onPatched, useOnChange } from "@odoo/owl";
import { patch } from "@web/core/utils/patch";
import { useVoiceRecorder, VoiceRecorder } from "./voice_recorder";
import { useVoiceTyping, VoiceTyping } from "./voice_typing";

patch(Composer, {
    components: { ...Composer.components, VoiceRecorder, VoiceTyping },
});

patch(Composer.prototype, {
    setup() {
        super.setup();
        this.voiceRecorder = useVoiceRecorder(
            {
                onRecordReady: (file) => {
                    if (this.props.composer().targetThread) {
                        return this.attachmentUploader.uploadFile(file, { voice: true });
                    }
                },
            },
            { rootRef: this.rootRef }
        );
        this.voiceTyping = useVoiceTyping({ onText: (text) => (this.voiceText = text) });
        useOnChange(
            () => [this.isVoiceBusy()],
            (isBusy) => {
                if (!isBusy) {
                    this.props.composer().autofocus++;
                }
            },
            { initialRun: false }
        );
        onPatched(() => {
            if (this.voiceText && !this.isVoiceBusy()) {
                this.editor?.shared.mail_composer.insert(this.voiceText, {
                    replaceSelection: false,
                    spaceBefore: true,
                });
                this.voiceText = "";
            }
        });
    },
    isVoiceBusy() {
        return Boolean(this.voiceRecorder?.recording || this.isVoiceTyping());
    },
    isVoiceTyping() {
        return Boolean(this.voiceTyping?.listening || this.voiceTyping?.finishing);
    },
    get areAllActionsDisabled() {
        return this.isVoiceBusy() || super.areAllActionsDisabled;
    },
    get composerActionsParams() {
        return {
            ...super.composerActionsParams,
            voiceRecorder: () => this.voiceRecorder,
            voiceTyping: () => this.voiceTyping,
        };
    },
    get isEditorDisabled() {
        return this.isVoiceBusy() || super.isEditorDisabled;
    },
    getEditorAttClass() {
        return {
            ...super.getEditorAttClass(),
            "o-mail-Composer-recordingEditor": this.voiceRecorder?.recording,
            "d-none": this.isVoiceTyping(),
        };
    },
    get isSendButtonDisabled() {
        return this.isVoiceBusy() || super.isSendButtonDisabled;
    },
    async editMessage() {
        if (this.isVoiceTyping()) {
            return this.voiceTyping.stop();
        }
        if (this.voiceRecorder?.recording) {
            return this.voiceRecorder.onClick();
        }
        return super.editMessage();
    },
});
