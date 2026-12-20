import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { X } from 'lucide-react';

const buttonVariants = cva(
    'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[4px] text-[14px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
    {
        variants: {
            variant: {
                primary: 'bg-[#26065D] text-white hover:bg-[#1B0442] dark:bg-blue-500 dark:hover:bg-blue-400',
                purple: 'bg-[#26065D] text-white hover:bg-[#1B0442] dark:bg-blue-500 dark:hover:bg-blue-400',
                secondary:
                    'bg-[#ECEBF0] text-[#191823] hover:bg-[#DFDDE6] dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700',
                outline:
                    'border border-[#767483] bg-white text-[#191823] hover:bg-[#F7F6F9] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800',
                ghost: 'text-[#353342] hover:bg-[#ECEBF0] hover:text-[#191823] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                danger: 'bg-red-600 text-white hover:bg-red-700',
            },
            size: {
                xs: 'h-8 px-3 text-[13px]',
                sm: 'h-8 px-3.5 text-[13px]',
                md: 'h-9 px-4 text-[14px]',
                lg: 'h-10 px-5 text-[14px]',
                icon: 'h-8 w-8',
            },
        },
        defaultVariants: {
            variant: 'primary',
            size: 'md',
        },
    }
);

export interface ButtonProps
    extends React.ButtonHTMLAttributes<HTMLButtonElement>,
        VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
    ({ className, variant, size, ...props }, ref) => (
        <button
            ref={ref}
            className={cn(buttonVariants({ variant, size, className }))}
            {...props}
        />
    )
);
Button.displayName = 'Button';

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            className={cn(
                'rounded-xs border border-card-line bg-white shadow-card dark:border-slate-700 dark:bg-slate-900',
                className
            )}
            {...props}
        />
    );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
    return <div className={cn('flex min-h-[71px] flex-col justify-center gap-1 border-b border-card-rule px-4 py-4 dark:border-slate-700', className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
    return <h3 className={cn('text-xl font-bold text-slate-900 dark:text-slate-100', className)} {...props} />;
}

export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
    return <p className={cn('text-sm text-slate-500 dark:text-slate-400', className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
    return <div className={cn('p-6', className)} {...props} />;
}

const badgeVariants = cva(
    'inline-flex items-center gap-1 rounded-xs px-2 py-0.5 text-2xs font-medium',
    {
        variants: {
            variant: {
                default: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
                blue: 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/20 dark:bg-blue-950/60 dark:text-blue-300',
                purple: 'bg-slate-100 text-slate-900 ring-1 ring-inset ring-slate-300 dark:bg-slate-800 dark:text-slate-100',
                green: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20 dark:bg-emerald-950/60 dark:text-emerald-300',
                success: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20 dark:bg-emerald-950/60 dark:text-emerald-300',
                amber: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20 dark:bg-amber-950/60 dark:text-amber-300',
                warning: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20 dark:bg-amber-950/60 dark:text-amber-300',
                red: 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/20 dark:bg-red-950/60 dark:text-red-300',
            },
        },
        defaultVariants: {
            variant: 'default',
        },
    }
);

export interface BadgeProps
    extends React.HTMLAttributes<HTMLSpanElement>,
        VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
    return <span className={cn(badgeVariants({ variant, className }))} {...props} />;
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
    ({ className, ...props }, ref) => (
        <input
            ref={ref}
            className={cn(
                'flex h-9 w-full rounded-[4px] border border-[#767483] bg-white px-3 py-1.5 text-[14px] font-normal text-[#191823] placeholder:text-[#5E5C6C] focus:border-[#26065D] focus:outline-none focus:ring-1 focus:ring-[#26065D] disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-400',
                className
            )}
            {...props}
        />
    )
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
    HTMLTextAreaElement,
    React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
    <textarea
        ref={ref}
        className={cn(
            'flex min-h-[80px] w-full rounded-md border border-field bg-white px-4 py-2 text-sm font-light text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-300',
            className
        )}
        {...props}
    />
));
Textarea.displayName = 'Textarea';

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
    ({ className, ...props }, ref) => (
        <select
            ref={ref}
            className={cn(
                'flex h-9 w-full rounded-[4px] border border-[#767483] bg-white px-3 py-1 text-[14px] font-normal text-[#191823] focus:border-[#26065D] focus:outline-none focus:ring-1 focus:ring-[#26065D] disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100',
                className
            )}
            {...props}
        />
    )
);
Select.displayName = 'Select';

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
    return (
        <label
            className={cn('block text-xs font-normal text-slate-900 dark:text-slate-300', className)}
            {...props}
        />
    );
}

export function Modal({
    open,
    onClose,
    title,
    description,
    children,
    footer,
    maxWidth = 'max-w-lg',
}: {
    open: boolean;
    onClose: () => void;
    title: string;
    description?: string;
    children: React.ReactNode;
    footer?: React.ReactNode;
    maxWidth?: string;
}) {
    if (!open) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
            <div
                className={cn(
                    'flex max-h-[90vh] w-full flex-col overflow-hidden rounded-md border border-card-line bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900',
                    maxWidth
                )}
            >
                <div className="flex shrink-0 items-start justify-between border-b border-card-rule px-6 py-4 dark:border-slate-800">
                    <div>
                        <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100">{title}</h3>
                        {description && (
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close"
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 cursor-pointer"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>
                <div className="flex-1 overflow-y-auto p-6">{children}</div>
                {footer && (
                    <div className="shrink-0 border-t border-slate-100 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-950/60">
                        {footer}
                    </div>
                )}
            </div>
        </div>
    );
}

export function EmptyState({
    icon: Icon,
    title,
    description,
    action,
}: {
    icon: React.ComponentType<{ className?: string }>;
    title: string;
    description: string;
    action?: React.ReactNode;
}) {
    return (
        <div className="flex flex-col items-center justify-center rounded-xs border border-card-line bg-white px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900/40">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                <Icon className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
            <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">{description}</p>
            {action && <div className="mt-4">{action}</div>}
        </div>
    );
}
