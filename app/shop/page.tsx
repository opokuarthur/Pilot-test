import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Shop | ARISTÉRA" };

// Placeholder until product photos and prices arrive.
export default function Shop() {
  return (
    <main className="shop">
      <img src="/emblem.svg" alt="" width={220} loading="lazy" />
      <h1>The shop opens soon</h1>
      <Link href="/">Back to the entrance</Link>
    </main>
  );
}
