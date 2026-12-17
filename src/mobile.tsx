import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const DockCtx = createContext<HTMLElement | null>(null);
const MobileCtx = createContext(false);

export function MobileProviders({ dock, children }: { dock: HTMLElement | null; children: ReactNode }) {
  const [mobile, setMobile] = useState(() => window.matchMedia("(max-width: 840px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 840px)");
    const fn = () => setMobile(mq.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);
  return (
    <MobileCtx.Provider value={mobile}>
      <DockCtx.Provider value={dock}>{children}</DockCtx.Provider>
    </MobileCtx.Provider>
  );
}

/** On a phone, move action controls into the bottom dock. On a wide screen, leave them in place. */
export function ActionSlot({ children }: { children: ReactNode }) {
  const mobile = useContext(MobileCtx);
  const dock = useContext(DockCtx);
  if (mobile && dock) return createPortal(<div className="dock-group">{children}</div>, dock);
  return <div className="action-inline">{children}</div>;
}
