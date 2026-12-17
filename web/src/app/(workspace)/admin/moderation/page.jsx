import { Suspense } from "react";
import RequireAuth from "@/components/RequireAuth";
import { Loading } from "@/components/ui";
import { ROLES } from "@/lib/roles";
import Moderation from "@/views/admin/Moderation";

export const metadata = { title: "Moderation" };

export default function Page() {
    return (
        <RequireAuth roles={ROLES.ADMIN}>
            <Suspense fallback={<Loading />}>
                <Moderation />
            </Suspense>
        </RequireAuth>
    );
}
