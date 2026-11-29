export function BrandMark({ className = "w-8 h-8" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center justify-center overflow-hidden bg-white p-0.5 ${className}`}
    >
      <img
        src="/images/4h-calapan-logo.png"
        alt="4-H Club City of Calapan logo"
        className="h-full w-full object-contain"
      />
    </span>
  );
}
