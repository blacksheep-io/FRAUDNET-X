import { Fingerprint } from "lucide-react";
export default function Brand() {
  return (
    <span className="brand">
      <span className="brand-mark">
        <Fingerprint size={26} aria-hidden="true" />
      </span>
      Fraudnet<span className="brand-x">X</span>
    </span>
  );
}
