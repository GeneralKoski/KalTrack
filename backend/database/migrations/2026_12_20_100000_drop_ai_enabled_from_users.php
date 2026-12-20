<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Toglie l'interruttore dell'AI per utente.
 *
 * Era nato per un rilascio pubblico con le funzioni AI a pagamento, abbandonato
 * il 20 dicembre 2026: l'app resta personale, e l'AI si accende con la chiave
 * nel bundle, senza account e senza un diritto da concedere.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('ai_enabled');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('ai_enabled')->default(true);
        });
    }
};
