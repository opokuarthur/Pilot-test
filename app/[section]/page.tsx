import type { Metadata } from "next";
import Link from "next/link";
import { SECTIONS } from "@/lib/site";

type Props = { params: Promise<{ section: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => SECTIONS.filter((s) => s.slug !== "shop").map(({ slug }) => ({ section: slug }));
const labelFor = async (params: Props["params"]) => {
  const { section } = await params;
  return SECTIONS.find((s) => s.slug === section)!.label;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${await labelFor(params)} | ARISTÉRA` };
}

// Placeholder for each section until its page is designed. The shop has its own.
export default async function Section({ params }: Props) {
  const label = await labelFor(params);
  return (
    <main className="soon">
      <Link href="/" className="emblem" aria-label="Back to the entrance" />
      <h1>{label}</h1>
      <p>Opening soon.</p>
      <nav className="menu" aria-label="Main">
        {SECTIONS.map((s) => (
          <Link key={s.slug} href={`/${s.slug}`} aria-current={s.label === label ? "page" : undefined}>
            {s.label}
          </Link>
        ))}
      </nav>
    </main>
  );
}
