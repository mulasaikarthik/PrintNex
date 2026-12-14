import { MONTHLY_PRICE_INR, TRIAL_DAYS } from '@printnex/shared';

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-16">
      <p className="text-sm font-semibold uppercase tracking-wide text-indigo-600">PrintNex</p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight">Print jobs from a QR code, straight to your shop printer.</h1>
      <p className="mt-4 text-lg text-slate-600">
        Customers scan your shop&apos;s QR code, upload documents from their phone and choose print settings. You approve each request on
        your Windows PC and PrintNex prints it.
      </p>
      <p className="mt-6 text-slate-700">
        {TRIAL_DAYS}-day free trial, then ₹{MONTHLY_PRICE_INR}/month per shop.
      </p>
      <div className="mt-10 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        Development build. Stage 1 contains the Windows print engine only. Customer uploads, shop accounts and billing are not built yet.
      </div>
    </main>
  );
}
