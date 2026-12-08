import mark from '../../electron/icon.png';

export function BrandName() {
  return <span className="brand-name"><img className="logo-mark" src={mark} alt="" />PweDeF</span>;
}

export function Wordmark() {
  return <BrandName />;
}
