// src/teacher/pages/SignupDetailPage.tsx — one person who signed up in the bot:
// what they sent (name, phone, Telegram), and the accept form — fix the name
// if needed, pick the group, "Qabul qilish". Their student account is created
// in that group and the bot tells them they can open the app. Or reject.
import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, Phone, Send, UserX } from "lucide-react";
import { useAcceptSignupMutation, useRejectSignupMutation, useSignupQuery } from "@/hooks/queries/useSignups";
import { useGroupsQuery } from "@/hooks/queries/useGroups";
import { Button, Input, Select } from "@/components/ui";
import { useTranslation } from "@/hooks/useTranslation";
import { useConfirm } from "@/hooks/useConfirm";
import { toast, getErrorMessage } from "@/lib/toast";
import { ApiError } from "@/services/apiClient";
import { humanDay } from "@/lib/humanDate";
import { Avatar, BackButton, EmptyBox, PageSkeleton, groupColor } from "../components/ui";

const isGone = (err: unknown) => err instanceof ApiError && (err.code === "SIGNUP_GONE" || err.status === 409);

export const SignupDetailPage = () => {
  const { id = "" } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: signup, isLoading, error, refetch } = useSignupQuery(id);
  const { data: allGroups = [] } = useGroupsQuery();
  const groups = allGroups.filter((g) => g.status === "active");
  const accept = useAcceptSignupMutation();
  const reject = useRejectSignupMutation();
  const { confirm, confirmModal } = useConfirm();
  const [form, setForm] = useState({ firstName: "", lastName: "", phone: "", groupId: "" });
  const [formError, setFormError] = useState<string | null>(null);

  // Prefill with what the student sent; one group → already picked.
  useEffect(() => {
    if (!signup) return;
    setForm((f) => ({
      firstName: f.firstName || signup.firstName,
      lastName: f.lastName || signup.lastName,
      phone: f.phone || (signup.phone ?? ""),
      groupId: f.groupId,
    }));
  }, [signup]);
  useEffect(() => {
    if (groups.length === 1 && !form.groupId) setForm((f) => ({ ...f, groupId: groups[0]!.id }));
  }, [groups.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading) return <PageSkeleton rows={3} />;
  if (error || !signup) {
    return (
      <>
        <BackButton to="/users" />
        <EmptyBox
          tone={isGone(error) ? "mu" : "er"}
          icon={isGone(error) ? UserX : AlertTriangle}
          title={isGone(error) ? t("us.su.gone") : getErrorMessage(error, t("common.error"))}
          action={
            isGone(error) ? (
              <Button onClick={() => navigate("/users")}>{t("us.su.title")}</Button>
            ) : (
              <Button onClick={() => refetch()}>{t("common.retry")}</Button>
            )
          }
        />
      </>
    );
  }

  const name = `${signup.firstName} ${signup.lastName}`.trim();
  const groupName = groups.find((g) => g.id === form.groupId)?.name ?? "";

  const handleAccept = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const firstName = form.firstName.trim();
    const lastName = form.lastName.trim();
    if (firstName.length < 2 || lastName.length < 2 || !form.groupId) {
      setFormError(t("us.fillRequired"));
      return;
    }
    try {
      const { studentId } = await accept.mutateAsync({
        id: signup.id,
        groupId: form.groupId,
        firstName,
        lastName,
        phone: form.phone.trim() || null,
      });
      toast.success(t("us.su.accepted", { name: `${firstName} ${lastName}`, group: groupName }));
      navigate(`/students/${studentId}`, { replace: true });
    } catch (err) {
      const message = isGone(err) ? t("us.su.gone") : getErrorMessage(err, t("common.error"));
      setFormError(message);
      toast.error(message);
    }
  };

  const handleReject = async () => {
    const ok = await confirm(t("us.su.rejectConfirm", { name }), {
      title: t("us.su.reject"),
      tone: "danger",
      confirmLabel: t("us.su.reject"),
    });
    if (!ok) return;
    try {
      await reject.mutateAsync(signup.id);
      toast.success(t("us.su.rejected"));
      navigate("/users", { replace: true });
    } catch (err) {
      toast.error(isGone(err) ? t("us.su.gone") : getErrorMessage(err, t("common.error")));
    }
  };

  const facts: [string, string][] = [
    [t("us.su.phone"), signup.phone ?? "—"],
    [t("us.su.username"), signup.telegramUsername ? `@${signup.telegramUsername}` : "—"],
    [t("us.su.tgName"), signup.telegramName || "—"],
    [t("us.su.joined"), humanDay(signup.completedAt, t)],
  ];

  return (
    <>
      <BackButton to="/users" />
      <section
        className="u-ghero grid justify-items-center gap-2 text-center"
        style={{ "--g": groupColor(signup.id) } as CSSProperties}
      >
        <Avatar name={name} seed={signup.id} size="xl" />
        <h1 className="break-words">{name}</h1>
        <div className="u-sd-acts mt-1.5 flex gap-3.5">
          {signup.phone && (
            <a className="u-sd-act" href={`tel:${signup.phone}`}>
              <span className="u-ib gl" aria-hidden="true">
                <Phone className="u-i m" strokeWidth={2} />
              </span>
              {t("us.people.actCall")}
            </a>
          )}
          {signup.telegramUsername && (
            <a className="u-sd-act" href={`https://t.me/${signup.telegramUsername}`} target="_blank" rel="noreferrer">
              <span className="u-ib gl" aria-hidden="true">
                <Send className="u-i m" strokeWidth={2} />
              </span>
              Telegram
            </a>
          )}
          <button type="button" className="u-sd-act" onClick={handleReject} disabled={reject.isPending}>
            <span className="u-ib gl" aria-hidden="true">
              <UserX className="u-i m" strokeWidth={2} />
            </span>
            {t("us.su.reject")}
          </button>
        </div>
      </section>

      <div className="u-two e u-sec">
        <div className="u-card">
          <h2 className="mb-1">{t("us.su.acceptTitle")}</h2>
          <p className="u-sub mb-3.5">{t("us.su.acceptHint")}</p>
          <form className="grid gap-3.5" onSubmit={handleAccept}>
            {groups.length === 0 ? (
              <p className="text-[14px] font-bold text-u-er">{t("us.su.noGroups")}</p>
            ) : (
              <Select
                label={t("us.su.group")}
                required
                value={form.groupId}
                onChange={(e) => setForm({ ...form, groupId: e.target.value })}
              >
                <option value="">{t("us.su.pickGroup")}</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </Select>
            )}
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Input
                label={t("students.firstName")}
                required
                value={form.firstName}
                onChange={(e) => setForm({ ...form, firstName: e.target.value })}
              />
              <Input
                label={t("students.lastName")}
                required
                value={form.lastName}
                onChange={(e) => setForm({ ...form, lastName: e.target.value })}
              />
            </div>
            <Input
              label={t("students.phone")}
              type="tel"
              placeholder="+998"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            {formError && <p className="text-[13px] font-bold text-u-er">{formError}</p>}
            <Button
              type="submit"
              isLoading={accept.isPending}
              disabled={!form.groupId || groups.length === 0}
            >
              {t("us.su.accept")}
            </Button>
          </form>
        </div>

        <div className="u-card">
          <dl className="grid gap-3">
            {facts.map(([label, value]) => (
              <div key={label} className="u-row min-w-0">
                <dt className="g text-u-mu">{label}</dt>
                <dd className="min-w-0 break-words text-right font-bold">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      {confirmModal}
    </>
  );
};
