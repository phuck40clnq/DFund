import { useEffect, useRef, useState } from "react";
import { api, type User } from "./api";
import { createDemoWallet, demoNames, shortAddress } from "./chain";
import { VerifyWallet } from "./components/VerifyWallet";
import { Workspace } from "./Workspace";

const ROLE_KEY = "dfund-demo-role";

function storedRole() {
  const raw = Number(localStorage.getItem(ROLE_KEY));
  return Number.isInteger(raw) && raw >= 0 && raw < demoNames.length ? raw : 0;
}

function RoleSwitcher({
  selected,
  onSelect,
}: {
  selected: number;
  onSelect: (index: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function onClickAway(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickAway);
    return () => document.removeEventListener("mousedown", onClickAway);
  }, []);
  return (
    <div className="role-switcher" ref={ref}>
      <button className="text-button" onClick={() => setOpen((value) => !value)}>
        Đổi vai trò ▾
      </button>
      {open && (
        <div className="role-menu">
          {demoNames.map((name, index) => (
            <button
              key={name}
              className={index === selected ? "active" : ""}
              onClick={() => {
                setOpen(false);
                if (index !== selected) onSelect(index);
              }}
            >
              <strong>{name.split(" · ")[0]}</strong>
              <small>{shortAddress(createDemoWallet(index).address)}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function DemoApp() {
  const [selected, setSelected] = useState(storedRole);
  const [session, setSession] = useState<{ role: number; user: User | null } | null>(null);
  const wallet = createDemoWallet(selected);
  useEffect(() => {
    let cancelled = false;
    localStorage.setItem(ROLE_KEY, String(selected));
    api<{ user: User | null }>("/me")
      .then((data) => {
        if (!cancelled) setSession({ role: selected, user: data.user });
      })
      .catch(() => {
        if (!cancelled) setSession({ role: selected, user: null });
      });
    return () => {
      cancelled = true;
    };
  }, [selected]);
  if (!session || session.role !== selected)
    return <main className="center-page">Đang mở ví demo…</main>;
  const { user } = session;
  if (!user || user.address.toLowerCase() !== wallet.address.toLowerCase())
    return (
      <VerifyWallet
        key={selected}
        wallet={wallet}
        onVerified={(verified) => setSession({ role: selected, user: verified })}
        initialName={demoNames[selected].split(" · ")[0]}
      />
    );
  return (
    <Workspace
      user={user}
      wallet={wallet}
      headerExtra={<RoleSwitcher selected={selected} onSelect={setSelected} />}
      onLogout={() => {
        api("/auth/logout", { method: "POST" }).finally(() => {
          location.assign("/");
        });
      }}
    />
  );
}
