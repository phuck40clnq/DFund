import { fundDisplayDescription, fundDisplayName } from "../fundDisplayName";
import { Link } from "react-router-dom";
import type { Draft } from "../api";
import { displayBalance, type FundStats } from "../fundStats";
import { FundArt } from "./FundArt";
import { MemberCount } from "./MemberCount";
import { ThemePill } from "./ThemePill";

function FundBalance({ stats }: { stats: FundStats | null | undefined }) {
  if (stats == null)
    return (
      <span className="muted">{stats === null ? "Balance unavailable" : "Loading balance…"}</span>
    );

  return (
    <div className="fund-card-stats">
      <div className="fund-balance">{displayBalance(stats.balance)}</div>
      {stats.open !== undefined && stats.open > 0 && (
        <span className="pill amber">
          {stats.open} open {stats.open === 1 ? "proposal" : "proposals"}
        </span>
      )}
    </div>
  );
}

/** 05-app.md §5.2: one fund (or draft) in a grid of `.cards`. */
export function FundCard({ fund, stats }: { fund: Draft; stats: FundStats | null | undefined }) {
  return (
    <Link
      className={fund.theme ? "fund-card themed" : "fund-card"}
      data-theme={fund.theme ?? undefined}
      to={fund.fund_address ? "/fund/" + fund.fund_address : "/draft/" + fund.id}
    >
      <FundArt seed={fund.fund_address ?? fund.id} theme={fund.theme} />
      <div className="workspace-card-body">
        <ThemePill theme={fund.theme} />
        <h3>{fundDisplayName(fund.name)}</h3>
        {fund.description && (
          <p className="fund-card-description">{fundDisplayDescription(fund.description)}</p>
        )}
        {fund.fund_address ? <FundBalance stats={stats} /> : <span className="pill">Draft</span>}
        <div className="fund-card-footer">
          <MemberCount count={fund.member_count} />
        </div>
      </div>
    </Link>
  );
}
