<?php

namespace App\Core\Services;

/**
 * Production runs on PostgreSQL only; this says what is wrong when the configured connection is anything else.
 */
class DatabaseRequirement
{
    /**
     * Commands that write to the database and must not run against an unsupported one.
     *
     * @var array<int, string>
     */
    public const GUARDED_COMMANDS = ['migrate', 'migrate:fresh', 'migrate:refresh', 'migrate:reset', 'migrate:rollback', 'db:seed', 'db:wipe'];

    public function problem(): ?string
    {
        if (! app()->isProduction()) {
            return null;
        }

        $required = (string) config('database.production_driver', 'pgsql');
        $connection = (string) config('database.default');
        $driver = (string) config("database.connections.{$connection}.driver", $connection);

        if ($driver === $required) {
            return null;
        }

        return "BoxDocuments needs PostgreSQL in production, but this installation is set to use \"{$driver}\". "
            .'Set DB_CONNECTION=pgsql with the PostgreSQL host, port (usually 5432), database, username and password, '
            .'remove any MySQL DB_URL or DATABASE_URL, then redeploy.';
    }
}
