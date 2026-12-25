import RequireAuth from "@/components/RequireAuth";
import { ROLES } from "@/lib/roles";
import RiskSentinel from "@/views/tenancy/RiskSentinel";

export const metadata = { title: "Open issues" };

export default function Page() {
    return (
        <RequireAuth roles={ROLES.TENANCY}>
            <RiskSentinel />
        </RequireAuth>
    );
}
