// src/teacher/pages/SignupsPage.tsx — "Foydalanuvchilar": people who pressed
// /start in the bot and sent their name, last name and phone. Each opens a
// page where the teacher puts them into a group (SignupDetailPage).
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ChevronRight, Search, UserPlus } from "lucide-react";
import { useSignupsQuery } from "@/hooks/queries/useSignups";
import { Button, Input } from "@/components/ui";
import { useTranslation } from "@/hooks/useTranslation";
import { getErrorMessage } from "@/lib/toast";
import { humanDay } from "@/lib/humanDate";
import { Avatar, EmptyBox, PageHeader, Skel } from "../components/ui";

export const SignupsPage = () => {
  const { t } = useTranslation();
  const { data: signups = [], isLoading, error, refetch } = useSignupsQuery();
  const [query, setQuery] = useState("");

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return signups;
    const digits = q.replace(/\D/g, "");
    return signups.filter(
      (s) =>
        `${s.firstName} ${s.lastName} ${s.telegramName} ${s.telegramUsername ?? ""}`.toLowerCase().includes(q) ||
        (digits.length >= 3 && (s.phone ?? "").replace(/\D/g, "").includes(digits)),
    );
  }, [signups, query]);

  return (
    <>
      <PageHeader
        title={t("us.su.title")}
        subtitle={signups.length ? t("us.su.count", { n: signups.length }) : t("us.su.subtitle")}
      />
      <p className="u-sub -mt-1 mb-3.5 max-w-[640px]">{t("us.su.hint")}</p>

      {signups.length > 5 && (
        <div className="mb-3.5">
          <Input
            type="search"
            leftIcon={<Search className="u-i" strokeWidth={2} aria-hidden="true" />}
            placeholder={t("us.su.search")}
            aria-label={t("us.su.search")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}

      {error ? (
        <EmptyBox
          tone="er"
          icon={AlertTriangle}
          title={getErrorMessage(error, t("common.error"))}
          action={<Button onClick={() => refetch()}>{t("common.retry")}</Button>}
        />
      ) : isLoading ? (
        <div className="u-cols c3 u-stack" aria-busy="true">
          {Array.from({ length: 4 }, (_, i) => (
            <Skel key={i} className="h-[76px]" />
          ))}
        </div>
      ) : signups.length === 0 ? (
        <EmptyBox tone="mu" icon={UserPlus} title={t("us.su.emptyTitle")} text={t("us.su.emptyText")} />
      ) : shown.length === 0 ? (
        <EmptyBox tone="mu" icon={Search} title={t("us.su.notFound")} />
      ) : (
        <div className="u-cols c3 u-stack">
          {shown.map((s) => {
            const name = `${s.firstName} ${s.lastName}`.trim();
            return (
              <Link key={s.id} to={`/users/${s.id}`} className="u-les min-w-0">
                <Avatar name={name} seed={s.id} />
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[17px]">{name}</b>
                  <small className="mt-0.5 block truncate text-[13.5px] font-semibold text-u-mu">
                    {[s.phone, s.telegramUsername && `@${s.telegramUsername}`].filter(Boolean).join(" · ")}
                  </small>
                  <small className="block text-[12.5px] text-u-mu">
                    {t("us.su.joined")}: {humanDay(s.completedAt, t)}
                  </small>
                </span>
                <ChevronRight className="u-i text-u-mu" strokeWidth={2} aria-hidden="true" />
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
};
