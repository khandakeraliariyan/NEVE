import RequireAuth from "@/components/RequireAuth";
import { ROLES } from "@/lib/roles";
import GovernanceIQ from "@/views/admin/GovernanceIQ";

export const metadata = { title: "AI governance" };

export default function Page() {
    return (
        <RequireAuth roles={ROLES.ADMIN}>
            <GovernanceIQ />
        </RequireAuth>
    );
}
