import mark from '../mascot.png';

export function BrandName() {
  return <span className="brand-name"><img className="logo-mark" src={mark} alt="" />PweDeF</span>;
}

export function Wordmark() {
  return <BrandName />;
}

/** The snail crawling along while something works: PweDeF's own loading sign. */
export function SnailLoader() {
  return (
    <div className="snail-loader" aria-hidden="true">
      <img src={mark} alt="" />
      <span className="snail-trail" />
    </div>
  );
}

/** A tiny snail for friendly confirmations ("Saved"). */
export function SnailMark({ size = 18 }: { size?: number }) {
  return <img className="snail-mark" src={mark} alt="" width={size} height={size} />;
}
