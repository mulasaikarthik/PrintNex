import type { Metadata } from 'next';
import { Container, DraftBanner } from '@/components/ui';

export const metadata: Metadata = { title: 'Privacy policy (draft)', robots: { index: false } };

export default function PrivacyPage() {
  return (
    <section className="bg-white py-16">
      <Container className="max-w-3xl">
        <DraftBanner />
        <article className="mt-8 space-y-5 text-[15px] leading-relaxed text-ink [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_p]:text-muted [&_li]:text-muted [&_ul]:list-disc [&_ul]:pl-5">
          <h1 className="text-3xl font-bold">Privacy policy</h1>
          <p>Draft version, December 2026. Owner to complete: legal entity name, address, grievance officer.</p>
          <h2>What we collect</h2>
          <ul>
            <li>Shop owner account: name, email, password (stored hashed by our authentication provider), shop name, phone and address.</li>
            <li>Shop PC: a random installation id, PC name, app version and the names of installed printers.</li>
            <li>Print requests: files customers upload, print settings, optional name and phone number, and print outcomes.</li>
          </ul>
          <h2>How we use it</h2>
          <p>Only to run PrintNex: sign-in, showing requests to the shop the customer chose, printing, billing and support.</p>
          <h2>Customer files</h2>
          <p>Files are stored in private storage that only the chosen shop can open. Owner to decide and state the retention period before launch.</p>
          <h2>Where data is stored</h2>
          <p>With our hosting providers (Supabase for database, authentication and file storage). Owner to state the region and processors.</p>
          <h2>Your rights</h2>
          <p>Owner to complete under India&apos;s Digital Personal Data Protection Act, 2023: access, correction, erasure, grievance redressal and contact details.</p>
        </article>
      </Container>
    </section>
  );
}
