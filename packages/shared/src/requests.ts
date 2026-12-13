import { sha256, stringToHex } from "viem";

export type FundingRequestContent = {
  id: string;
  fund_address: string;
  creator: string;
  title: string;
  details: string;
  recipient: string;
  amount: string;
  version: number;
};

/** A stable encoding shared by the API and the browser's independent integrity check. */
export function fundingRequestDigest(row: FundingRequestContent) {
  return sha256(
    stringToHex(
      JSON.stringify({
        id: row.id,
        fund: row.fund_address.toLowerCase(),
        creator: row.creator.toLowerCase(),
        title: row.title,
        details: row.details,
        recipient: row.recipient.toLowerCase(),
        amount: row.amount,
        version: row.version,
      }),
    ),
  );
}
