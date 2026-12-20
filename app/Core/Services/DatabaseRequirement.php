<?php

namespace App\Core\Services;

/**
 * Production runs on PostgreSQL or MySQL; this says what is wrong when the configured connection is anything else.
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

        $supported = (array) config('database.production_drivers', ['pgsql', 'mysql', 'mariadb']);
        $connection = (string) config('database.default');
        $driver = (string) config("database.connections.{$connection}.driver", $connection);

        if (in_array($driver, $supported, true)) {
            return null;
        }

        return "BoxDocuments needs PostgreSQL or MySQL in production, but this installation is set to use \"{$driver}\". "
            .'Set DB_CONNECTION to pgsql or mysql with the database host, port, database, username and password, then redeploy.';
    }
}
