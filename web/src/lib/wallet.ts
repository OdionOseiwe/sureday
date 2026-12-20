import { getAddress, getNetworkDetails, isConnected, requestAccess, signTransaction } from "@stellar/varial-sdk";

/** Ask Varial for the person's address. */
export async function connectWallet(networkPassphrase: string): Promise<string> {
  if (!(await isConnected()).isConnected) {
    throw new Error("Varial isn't installed in this browser. Get it from varialwallet.com, then reload this page.");
  }
  const access = await requestAccess();
  if (access.error || !access.address) throw new Error("Varial didn't share an address. Approve the request to connect.");
  const network = await getNetworkDetails();
  if (network.networkPassphrase !== networkPassphrase) {
    throw new Error("Varial is on a different network. Switch it to Testnet, then connect again.");
  }
  return access.address;
}

/** The address from an earlier visit, if Varial still allows it. */
export async function rememberedAddress(): Promise<string | null> {
  try {
    if (!(await isConnected()).isConnected) return null;
    return (await getAddress()).address || null;
  } catch {
    return null;
  }
}

export async function sign(xdr: string, address: string, networkPassphrase: string): Promise<string> {
  const signed = await signTransaction(xdr, { address, networkPassphrase });
  if (signed.error || !signed.signedTxXdr) throw new Error("You didn't approve it in Varial, so nothing was sent.");
  return signed.signedTxXdr;
}
