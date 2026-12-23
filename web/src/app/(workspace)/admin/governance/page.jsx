import RequireAuth from "@/components/RequireAuth";
import { ROLES } from "@/lib/roles";
import GovernanceIQ from "@/views/admin/GovernanceIQ";

export const metadata = { title: "GovernanceIQ" };

export default function Page() {
    return (
        <RequireAuth roles={ROLES.ADMIN}>
            <GovernanceIQ />
        </RequireAuth>
    );
}
