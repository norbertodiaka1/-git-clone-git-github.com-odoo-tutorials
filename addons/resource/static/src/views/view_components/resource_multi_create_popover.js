import { MultiCreatePopover } from "@web/views/view_components/multi_create_popover";
import { AttendanceDurationKeeper } from "@resource/components/resource_calendar_attendance_popover/attendance_duration_keeper";

export class ResourceMultiCreatePopover extends MultiCreatePopover {
    /**
     * @override
     */
    setup() {
        super.setup();
        const durationKeeper = new AttendanceDurationKeeper();
        const { onModelLoaded } = this.multiCreateRecordProps.hooks;
        this.multiCreateRecordProps.hooks = {
            onModelLoaded: (record) => {
                onModelLoaded(record);
                durationKeeper.track(record);
            },
            onRecordChanged: (record) => durationKeeper.onRecordChanged(record),
        };
    }
}
