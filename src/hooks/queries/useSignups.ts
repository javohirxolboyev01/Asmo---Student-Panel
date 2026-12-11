// src/hooks/queries/useSignups.ts — the bot's waiting sign-ups (teacher panel).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { signupService } from "@/services/signupService";

const KEY = ["telegram-signups"] as const;

/** Polled lightly: the nav badge shows new sign-ups without a reload. */
export const useSignupsQuery = () =>
  useQuery({ queryKey: KEY, queryFn: signupService.list, refetchInterval: 60_000 });

export const useSignupQuery = (id: string | undefined) =>
  useQuery({ queryKey: [...KEY, id], queryFn: () => signupService.get(id as string), enabled: !!id, retry: false });

export const useAcceptSignupMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: string } & Parameters<typeof signupService.accept>[1]) =>
      signupService.accept(id, payload),
    // Only the list: the open sign-up page is left as is (fetching it again would 409).
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: KEY, exact: true });
      void queryClient.invalidateQueries({ queryKey: ["students"] });
      void queryClient.invalidateQueries({ queryKey: ["groups"] });
    },
  });
};

export const useRejectSignupMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => signupService.reject(id),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: KEY, exact: true }),
  });
};
