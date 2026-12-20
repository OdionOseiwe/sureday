import { createContext, use, useCallback, useEffect, useState, type ReactNode } from "react";
import { api, type ActionRequest, type Config } from "./api";
import { connectWallet, rememberedAddress, sign } from "./wallet";

interface Session {
  config: Config | null;
  configError: string | null;
  address: string | null;
  connect: () => Promise<void>;
  disconnect: () => void;
  /** Demo mode only: act as the sample agency or worker. */
  useDemoAccount: (role: "agency" | "worker") => void;
  /** Prepare, sign and send. Returns the transaction hash, or null in demo mode. */
  send: (action: ActionRequest) => Promise<string | null>;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<Config | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [address, setAddress] = useState<string | null>(null);

  useEffect(() => {
    api.config().then(async (loaded) => {
      if (loaded.mode === "testnet") setAddress(await rememberedAddress());
      setConfig(loaded);
    }, (error: Error) => setConfigError(error.message));
  }, []);

  const connect = useCallback(async () => {
    if (config?.networkPassphrase) setAddress(await connectWallet(config.networkPassphrase));
  }, [config]);

  const useDemoAccount = useCallback(
    (role: "agency" | "worker") => setAddress(config?.demoAccounts?.[role] ?? null),
    [config],
  );

  const send = useCallback(
    async (action: ActionRequest) => {
      if (!address) throw new Error("Connect a wallet first.");
      const { xdr } = await api.prepare({ ...action, caller: address });
      if (!xdr) return null;
      const signed = await sign(xdr, address, config!.networkPassphrase!);
      return (await api.submit(signed)).hash;
    },
    [address, config],
  );

  return (
    <SessionContext value={{ config, configError, address, connect, disconnect: () => setAddress(null), useDemoAccount, send }}>
      {children}
    </SessionContext>
  );
}

export function useSession(): Session {
  const session = use(SessionContext);
  if (!session) throw new Error("useSession needs a SessionProvider");
  return session;
}
