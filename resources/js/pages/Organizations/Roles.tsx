import React, { useState } from "react";
import { Head, Link, router, useForm } from "@inertiajs/react";
import { Lock, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { AppShellLayout } from "@/layouts/AppShellLayout";
import { PageHeader } from "@/components/PageSections";
import {
    Badge,
    Button,
    Card,
    Input,
    Label,
    Modal,
    Select,
    Textarea,
} from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

interface RoleRow {
    id: number;
    name: string;
    description: string | null;
    is_custom: boolean;
    is_owner: boolean;
    members_count: number;
    permissions: string[];
}

interface PermissionGroup {
    module: string;
    permissions: { slug: string; name: string }[];
}

const MODULE_LABELS: Record<string, string> = {
    documents: "Documents",
    "client-portal": "Client Portal and Document Collection",
    signatures: "Digital Signatures",
    renewals: "Renewals and Expiry Reminders",
    platform: "Workspace, team and billing",
};

const MODULE_ORDER = Object.keys(MODULE_LABELS);

function moduleRank(module: string): number {
    const rank = MODULE_ORDER.indexOf(module);
    return rank === -1 ? MODULE_ORDER.length : rank;
}

export default function Roles({
    roles,
    permissionGroups,
    canManage,
    planAllowsCustomRoles,
}: {
    roles: RoleRow[];
    permissionGroups: PermissionGroup[];
    canManage: boolean;
    planAllowsCustomRoles: boolean;
}) {
    const [editing, setEditing] = useState<RoleRow | "new" | null>(null);
    const [confirmingDelete, setConfirmingDelete] = useState<number | null>(
        null,
    );
    const totalPermissions = permissionGroups.reduce(
        (sum, group) => sum + group.permissions.length,
        0,
    );
    const canEditCustom = canManage && planAllowsCustomRoles;
    const permissionName = (slug: string) =>
        permissionGroups
            .flatMap((g) => g.permissions)
            .find((p) => p.slug === slug)?.name ?? slug;

    return (
        <AppShellLayout>
            <Head title="Roles and Permissions" />

            <div className="page-body space-y-6">
                <PageHeader
                    title="Roles and Permissions"
                    icon={ShieldCheck}
                    description="Decide exactly what each person in your workspace can see and do."
                    actions={
                        canEditCustom && (
                            <Button onClick={() => setEditing("new")}>
                                <Plus className="h-4 w-4" />
                                New role
                            </Button>
                        )
                    }
                />

                {!planAllowsCustomRoles && (
                    <Card className="flex flex-wrap items-center justify-between gap-4 border-[#26065D]/30 bg-[#F7F6F9] p-5 dark:bg-slate-900">
                        <div className="flex items-start gap-3">
                            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[#26065D] dark:text-blue-300" />
                            <div>
                                <p className="font-semibold text-[#191823] dark:text-white">
                                    Custom roles are part of the Business plan
                                </p>
                                <p className="text-sm text-[#5B5966] dark:text-slate-400">
                                    Create roles with exactly the permissions
                                    you choose, such as a reviewer who can
                                    approve client uploads but never delete
                                    files.
                                    {roles.some((r) => r.is_custom) &&
                                        " Custom roles you already have keep working."}
                                </p>
                            </div>
                        </div>
                        <Link href="/settings/organization/billing">
                            <Button variant="outline">See plans</Button>
                        </Link>
                    </Card>
                )}

                <Card className="overflow-hidden">
                    <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,3fr)_120px_120px] gap-4 border-b border-[#ECEBF0] px-5 py-3 text-sm font-semibold text-[#5B5966] md:grid dark:border-slate-800">
                        <span>Role</span>
                        <span>Permissions</span>
                        <span>Members</span>
                        <span className="sr-only">Actions</span>
                    </div>
                    <ul className="divide-y divide-[#ECEBF0] dark:divide-slate-800">
                        {roles.map((role) => (
                            <li
                                key={role.id}
                                className="grid gap-3 px-5 py-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_120px_120px] md:items-center md:gap-4"
                            >
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-semibold text-[#191823] dark:text-white">
                                            {role.name}
                                        </span>
                                        <Badge
                                            variant={
                                                role.is_custom
                                                    ? "blue"
                                                    : "default"
                                            }
                                        >
                                            {role.is_custom
                                                ? "Custom"
                                                : "Standard"}
                                        </Badge>
                                    </div>
                                    {role.description && (
                                        <p className="mt-0.5 text-sm text-[#5B5966] dark:text-slate-400">
                                            {role.description}
                                        </p>
                                    )}
                                </div>
                                <p className="text-sm text-[#5B5966] dark:text-slate-400">
                                    {role.is_owner ? (
                                        "Everything, including ownership and billing"
                                    ) : (
                                        <>
                                            <span className="font-medium text-[#191823] dark:text-slate-200">
                                                {role.permissions.length} of{" "}
                                                {totalPermissions}
                                            </span>
                                            {" · "}
                                            {role.permissions
                                                .slice(0, 3)
                                                .map(permissionName)
                                                .join(", ")}
                                            {role.permissions.length > 3 &&
                                                ` and ${role.permissions.length - 3} more`}
                                        </>
                                    )}
                                </p>
                                <p className="text-sm text-[#191823] dark:text-slate-200">
                                    {role.members_count}{" "}
                                    {role.members_count === 1
                                        ? "member"
                                        : "members"}
                                </p>
                                <div className="flex justify-end gap-1">
                                    {role.is_custom && canEditCustom && (
                                        <Button
                                            size="xs"
                                            variant="ghost"
                                            onClick={() => setEditing(role)}
                                            aria-label={`Edit ${role.name}`}
                                        >
                                            <Pencil className="h-4 w-4" />
                                        </Button>
                                    )}
                                    {role.is_custom && canManage && (
                                        <Button
                                            size="xs"
                                            variant="ghost"
                                            onClick={() =>
                                                setConfirmingDelete(role.id)
                                            }
                                            aria-label={`Delete ${role.name}`}
                                        >
                                            <Trash2 className="h-4 w-4 text-red-600" />
                                        </Button>
                                    )}
                                </div>
                                {confirmingDelete === role.id && (
                                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900 md:col-span-4 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                                        <span>
                                            Delete "{role.name}"?
                                            {role.members_count > 0 &&
                                                " Give its members another role first."}
                                        </span>
                                        <span className="flex gap-2">
                                            <Button
                                                size="xs"
                                                variant="danger"
                                                disabled={
                                                    role.members_count > 0
                                                }
                                                onClick={() =>
                                                    router.delete(
                                                        `/settings/organization/roles/${role.id}`,
                                                        {
                                                            preserveScroll: true,
                                                            onFinish: () =>
                                                                setConfirmingDelete(
                                                                    null,
                                                                ),
                                                        },
                                                    )
                                                }
                                            >
                                                Delete role
                                            </Button>
                                            <Button
                                                size="xs"
                                                variant="outline"
                                                onClick={() =>
                                                    setConfirmingDelete(null)
                                                }
                                            >
                                                Keep
                                            </Button>
                                        </span>
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                </Card>

                <p className="text-sm text-[#5B5966] dark:text-slate-400">
                    Assign roles to people on{" "}
                    <Link
                        href="/settings/organization/members"
                        className="text-blue-600 underline dark:text-blue-300"
                    >
                        Team Members
                    </Link>
                    .
                </p>
            </div>

            {editing && (
                <RoleForm
                    key={editing === "new" ? "new" : editing.id}
                    role={editing === "new" ? null : editing}
                    roles={roles}
                    permissionGroups={permissionGroups}
                    onClose={() => setEditing(null)}
                />
            )}
        </AppShellLayout>
    );
}

function RoleForm({
    role,
    roles,
    permissionGroups,
    onClose,
}: {
    role: RoleRow | null;
    roles: RoleRow[];
    permissionGroups: PermissionGroup[];
    onClose: () => void;
}) {
    const form = useForm({
        name: role?.name ?? "",
        description: role?.description ?? "",
        permissions: role?.permissions ?? ([] as string[]),
    });

    const toggle = (slug: string, on: boolean) =>
        form.setData(
            "permissions",
            on
                ? [...form.data.permissions, slug]
                : form.data.permissions.filter((p) => p !== slug),
        );

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        const options = { preserveScroll: true, onSuccess: onClose };
        if (role) {
            form.put(`/settings/organization/roles/${role.id}`, options);
        } else {
            form.post("/settings/organization/roles", options);
        }
    };

    return (
        <Modal
            open
            onClose={onClose}
            maxWidth="max-w-2xl"
            title={role ? `Edit ${role.name}` : "New role"}
            description={
                role && role.members_count > 0
                    ? `${role.members_count} ${role.members_count === 1 ? "person has" : "people have"} this role. Changes apply to them straight away.`
                    : "Pick the permissions people with this role should have."
            }
            footer={
                <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        form="role-form"
                        disabled={form.processing}
                    >
                        {form.processing
                            ? "Saving..."
                            : role
                              ? "Save role"
                              : "Create role"}
                    </Button>
                </div>
            }
        >
            <form id="role-form" onSubmit={submit} className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                        <Label htmlFor="role-name">Name</Label>
                        <Input
                            id="role-name"
                            value={form.data.name}
                            onChange={(e) =>
                                form.setData("name", e.target.value)
                            }
                            placeholder="e.g. Reviewer"
                            maxLength={60}
                            required
                        />
                        {form.errors.name && (
                            <p className="mt-1 text-xs text-red-600">
                                {form.errors.name}
                            </p>
                        )}
                    </div>
                    {!role && (
                        <div>
                            <Label htmlFor="role-copy">Start from</Label>
                            <Select
                                id="role-copy"
                                defaultValue=""
                                onChange={(e) => {
                                    const source = roles.find(
                                        (r) => String(r.id) === e.target.value,
                                    );
                                    form.setData(
                                        "permissions",
                                        source ? [...source.permissions] : [],
                                    );
                                }}
                            >
                                <option value="">No permissions</option>
                                {roles
                                    .filter((r) => !r.is_owner)
                                    .map((r) => (
                                        <option key={r.id} value={r.id}>
                                            Copy {r.name}
                                        </option>
                                    ))}
                            </Select>
                        </div>
                    )}
                    <div className="sm:col-span-2">
                        <Label htmlFor="role-description">
                            Description (optional)
                        </Label>
                        <Textarea
                            id="role-description"
                            rows={2}
                            value={form.data.description}
                            onChange={(e) =>
                                form.setData("description", e.target.value)
                            }
                            maxLength={255}
                        />
                    </div>
                </div>

                <div className="space-y-4">
                    {[...permissionGroups]
                        .sort(
                            (a, b) =>
                                moduleRank(a.module) - moduleRank(b.module),
                        )
                        .map((group) => {
                            const slugs = group.permissions.map((p) => p.slug);
                            const allOn = slugs.every((s) =>
                                form.data.permissions.includes(s),
                            );
                            return (
                                <fieldset
                                    key={group.module}
                                    className="rounded-md border border-[#E3E1E8] dark:border-slate-700"
                                >
                                    <legend className="sr-only">
                                        {MODULE_LABELS[group.module] ??
                                            group.module}
                                    </legend>
                                    <div className="flex items-center justify-between border-b border-[#ECEBF0] px-3 py-2 dark:border-slate-800">
                                        <span className="text-sm font-semibold text-[#191823] dark:text-white">
                                            {MODULE_LABELS[group.module] ??
                                                group.module}
                                        </span>
                                        <button
                                            type="button"
                                            className="text-xs text-blue-600 underline cursor-pointer dark:text-blue-300"
                                            onClick={() =>
                                                form.setData(
                                                    "permissions",
                                                    allOn
                                                        ? form.data.permissions.filter(
                                                              (p) =>
                                                                  !slugs.includes(
                                                                      p,
                                                                  ),
                                                          )
                                                        : Array.from(
                                                              new Set([
                                                                  ...form.data
                                                                      .permissions,
                                                                  ...slugs,
                                                              ]),
                                                          ),
                                                )
                                            }
                                        >
                                            {allOn ? "Clear all" : "Select all"}
                                        </button>
                                    </div>
                                    <div className="grid gap-x-4 gap-y-2 p-3 sm:grid-cols-2">
                                        {group.permissions.map((permission) => (
                                            <label
                                                key={permission.slug}
                                                className="flex cursor-pointer items-center gap-2 text-sm"
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={form.data.permissions.includes(
                                                        permission.slug,
                                                    )}
                                                    onChange={(e) =>
                                                        toggle(
                                                            permission.slug,
                                                            e.target.checked,
                                                        )
                                                    }
                                                    className="h-4 w-4 rounded-xs border-slate-400"
                                                />
                                                <span
                                                    className={cn(
                                                        "text-[#191823] dark:text-slate-200",
                                                    )}
                                                >
                                                    {permission.name}
                                                </span>
                                            </label>
                                        ))}
                                    </div>
                                </fieldset>
                            );
                        })}
                    {form.errors.permissions && (
                        <p className="text-xs text-red-600">
                            {form.errors.permissions}
                        </p>
                    )}
                </div>
            </form>
        </Modal>
    );
}
