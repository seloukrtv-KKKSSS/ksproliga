"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, type ReactNode } from "react"
import { getSafeReturnTo, withReturnTo } from "@/lib/detail-navigation"

type Props = { href: string; children: ReactNode; className?: string; back?: boolean }

function BackLink({ href, ...props }: Omit<Props, "back">) {
  const params = useSearchParams()
  return <Link {...props} href={getSafeReturnTo(params.get("returnTo") ?? undefined, href)} prefetch={false} />
}

// Keep the shared HTML independent of each visitor's navigation history.
// Only add returnTo during navigation so crawlers see a finite set of URLs.
export default function DetailLink({ back, ...props }: Props) {
  const router = useRouter()
  if (back) {
    return (
      <Suspense fallback={<Link {...props} prefetch={false} />}>
        <BackLink {...props} />
      </Suspense>
    )
  }
  return (
    <Link
      {...props}
      prefetch={false}
      onNavigate={(event) => {
        if (props.href === "#") return
        event.preventDefault()
        const { pathname, search, hash } = window.location
        const current = pathname + search + hash
        router.push(withReturnTo(props.href, current.length > 1024 ? pathname : current))
      }}
    />
  )
}
