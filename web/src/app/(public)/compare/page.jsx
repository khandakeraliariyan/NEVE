import { Suspense } from "react";
import { Loading } from "@/components/ui";
import PropertyComparison from "@/views/public/PropertyComparison";

export const metadata = { title: "Compare properties" };

export default function Page() {
    return (
        <Suspense fallback={<Loading />}>
            <PropertyComparison />
        </Suspense>
    );
}
