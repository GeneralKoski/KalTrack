<?php

namespace Tests\Feature;

use App\Models\SharedStat;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AccountTest extends TestCase
{
    use RefreshDatabase;

    private array $valid = [
        'email' => 'anna@example.test',
        'password' => 'password123',
        'handle' => 'anna',
        'displayName' => 'Anna',
    ];

    public function test_registrazione_e_login(): void
    {
        $this->postJson('/api/register', $this->valid)
            ->assertCreated()
            ->assertJsonStructure(['token', 'handle']);

        $this->postJson('/api/login', [
            'login' => 'anna@example.test',
            'password' => 'password123',
        ])->assertOk()->assertJsonStructure(['token']);
    }

    public function test_si_entra_anche_con_il_nome_utente(): void
    {
        $this->postJson('/api/register', $this->valid)->assertCreated();

        $this->postJson('/api/login', [
            'login' => 'anna',
            'password' => 'password123',
        ])->assertOk()->assertJsonStructure(['token']);
    }

    /**
     * Un nome utente si scrive a mano su una tastiera del telefono, che mette
     * la maiuscola per conto suo. Rifiutare "Anna" a chi si e' registrato come
     * "anna" sarebbe un errore incomprensibile.
     */
    public function test_il_nome_utente_non_e_sensibile_alle_maiuscole(): void
    {
        $this->postJson('/api/register', $this->valid)->assertCreated();

        $this->postJson('/api/login', [
            'login' => 'ANNA',
            'password' => 'password123',
        ])->assertOk();
    }

    public function test_un_nome_utente_inesistente_non_entra(): void
    {
        $this->postJson('/api/register', $this->valid)->assertCreated();

        $this->postJson('/api/login', [
            'login' => 'nessuno',
            'password' => 'password123',
        ])->assertStatus(422);
    }

    /**
     * Prima di `__('auth.failed')` questo messaggio era una stringa fissa in
     * italiano scritta dentro `AuthController`: un telefono in inglese
     * riceveva comunque "Credenziali non corrette.", nonostante
     * `SetLocaleFromHeader` esista apposta perche' i messaggi del server
     * seguano `Accept-Language`.
     */
    public function test_il_rifiuto_segue_la_lingua_dell_intestazione(): void
    {
        $this->postJson('/api/register', $this->valid)->assertCreated();

        $this->withHeader('Accept-Language', 'en')
            ->postJson('/api/login', [
                'login' => 'nessuno',
                'password' => 'password123',
            ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'These credentials do not match our records.');

        $this->withHeader('Accept-Language', 'it')
            ->postJson('/api/login', [
                'login' => 'nessuno',
                'password' => 'password123',
            ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Credenziali non corrette.');
    }

    /**
     * I due messaggi sul nome utente erano stringhe in italiano scritte dentro
     * `RegisterRequest` e `UniqueHandle`: un telefono in inglese li riceveva
     * in italiano, a differenza di tutti gli altri errori di validazione.
     */
    public function test_il_formato_del_nome_utente_segue_la_lingua_dell_intestazione(): void
    {
        $this->withHeader('Accept-Language', 'en')
            ->postJson('/api/register', [...$this->valid, 'handle' => 'anna!'])
            ->assertStatus(422)
            ->assertJsonPath('message', 'The username may only contain letters, numbers and underscores.')
            ->assertJsonPath('errors.handle.0', 'The username may only contain letters, numbers and underscores.');

        $this->withHeader('Accept-Language', 'it')
            ->postJson('/api/register', [...$this->valid, 'handle' => 'anna!'])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Il nome utente può contenere solo lettere, numeri e underscore.')
            ->assertJsonPath('errors.handle.0', 'Il nome utente può contenere solo lettere, numeri e underscore.');
    }

    public function test_il_nome_utente_preso_segue_la_lingua_dell_intestazione(): void
    {
        $this->postJson('/api/register', $this->valid)->assertCreated();
        $altro = [...$this->valid, 'email' => 'altra@example.test'];

        $this->withHeader('Accept-Language', 'en')
            ->postJson('/api/register', $altro)
            ->assertStatus(422)
            ->assertJsonPath('message', 'This username is already taken.')
            ->assertJsonPath('errors.handle.0', 'This username is already taken.');

        $this->withHeader('Accept-Language', 'it')
            ->postJson('/api/register', $altro)
            ->assertStatus(422)
            ->assertJsonPath('message', 'Questo nome utente è già preso.')
            ->assertJsonPath('errors.handle.0', 'Questo nome utente è già preso.');
    }

    public function test_un_handle_gia_preso_viene_rifiutato(): void
    {
        $this->postJson('/api/register', $this->valid)->assertCreated();

        $this->postJson('/api/register', [
            ...$this->valid,
            'email' => 'altra@example.test',
        ])->assertUnprocessable()->assertJsonValidationErrors('handle');
    }

    /**
     * Maiuscole e caratteri strani fuori: due handle che differiscono solo per
     * le maiuscole sarebbero due persone indistinguibili in una lista.
     */
    public function test_l_handle_accetta_lettere_numeri_e_underscore(): void
    {
        // 'Anna' non e' piu' qui: le maiuscole si possono scrivere e si
        // conservano. Quel che resta fuori e' cio' che rende un nome utente
        // ambiguo da scrivere o da leggere.
        foreach (['an na', 'anna!', 'an', 'aà'] as $handle) {
            $this->postJson('/api/register', [
                ...$this->valid,
                'email' => "{$handle}@example.test",
                'handle' => $handle,
            ])->assertUnprocessable();
        }

        $this->postJson('/api/register', [
            ...$this->valid,
            'handle' => 'anna_2',
        ])->assertCreated();
    }

    public function test_la_password_sbagliata_non_dice_se_l_email_esiste(): void
    {
        $this->postJson('/api/register', $this->valid)->assertCreated();

        $esistente = $this->postJson('/api/login', [
            'email' => 'anna@example.test',
            'password' => 'sbagliata',
        ]);
        $inesistente = $this->postJson('/api/login', [
            'email' => 'nessuno@example.test',
            'password' => 'sbagliata',
        ]);

        $esistente->assertUnprocessable();
        $inesistente->assertUnprocessable();
        $this->assertSame(
            $esistente->json('message'),
            $inesistente->json('message'),
        );
    }

    public function test_le_condivisioni_partono_tutte_spente(): void
    {
        $this->postJson('/api/register', $this->valid);
        $user = User::where('handle', 'anna')->firstOrFail();

        $this->actingAs($user)->getJson('/api/me')
            ->assertOk()
            ->assertJsonPath('shares.calories', false)
            ->assertJsonPath('shares.steps', false)
            ->assertJsonPath('shares.weight', false)
            ->assertJsonPath('shares.workouts', false);
    }

    public function test_si_cambiano_le_condivisioni(): void
    {
        $this->postJson('/api/register', $this->valid);
        $user = User::where('handle', 'anna')->firstOrFail();

        $this->actingAs($user)->patchJson('/api/me', [
            'shareSteps' => true,
            'bio' => 'Corro la mattina',
        ])->assertOk()
            ->assertJsonPath('shares.steps', true)
            ->assertJsonPath('shares.calories', false)
            ->assertJsonPath('bio', 'Corro la mattina');
    }

    public function test_il_telefono_pubblica_i_totali_e_li_sostituisce(): void
    {
        $this->postJson('/api/register', $this->valid);
        $user = User::where('handle', 'anna')->firstOrFail();

        $this->actingAs($user)->putJson('/api/me/stats', [
            'days' => [
                ['date' => '2026-08-28', 'kcal' => 2100, 'steps' => 9450],
                ['date' => '2026-08-29', 'kcal' => 1800, 'steps' => null],
            ],
        ])->assertOk()->assertJsonPath('synced', 2);

        $this->assertSame(2, SharedStat::count());
        // Null resta null: il telefono dice "non registrato", non "zero".
        $this->assertNull(SharedStat::where('date', '2026-08-29')->first()->steps);

        // Una seconda pubblicazione sostituisce, non aggiunge.
        $this->actingAs($user)->putJson('/api/me/stats', [
            'days' => [['date' => '2026-08-28', 'kcal' => 2200]],
        ])->assertOk();

        $this->assertSame(2, SharedStat::count());
        $this->assertSame(2200, SharedStat::where('date', '2026-08-28')->first()->kcal);
    }

    public function test_i_totali_implausibili_sono_rifiutati(): void
    {
        $this->postJson('/api/register', $this->valid);
        $user = User::where('handle', 'anna')->firstOrFail();

        $this->actingAs($user)->putJson('/api/me/stats', [
            'days' => [['date' => '2026-08-28', 'weightKg' => 900]],
        ])->assertUnprocessable();

        $this->actingAs($user)->putJson('/api/me/stats', [
            'days' => [['date' => '28/08/2026']],
        ])->assertUnprocessable();
    }

    /**
     * Le maiuscole si conservano ma non distinguono: due nomi utente che
     * differiscono solo per quelle sarebbero due persone che nessuna lista sa
     * separare, e - da quando si entra anche col nome utente - due righe che
     * l'accesso non saprebbe scegliere.
     */
    public function test_un_nome_utente_gia_preso_lo_e_anche_con_altre_maiuscole(): void
    {
        $this->postJson('/api/register', [...$this->valid, 'handle' => 'GeneralKoski'])
            ->assertCreated();

        $this->postJson('/api/register', [
            ...$this->valid,
            'email' => 'altro@example.test',
            'handle' => 'generalkoski',
        ])->assertUnprocessable();
    }

    public function test_le_maiuscole_del_nome_utente_si_conservano(): void
    {
        $this->postJson('/api/register', [...$this->valid, 'handle' => 'GeneralKoski'])
            ->assertCreated()
            ->assertJsonPath('handle', 'GeneralKoski');
    }

    /**
     * La ricerca segue la stessa regola dell'unicita': se "A" e "a" sono lo
     * stesso nome quando si registra, devono esserlo anche quando si cerca.
     * Altrimenti un profilo esistente non si trova, e chi cerca conclude che
     * la persona non e' iscritta.
     */
    public function test_la_ricerca_ignora_le_maiuscole(): void
    {
        $this->postJson('/api/register', [...$this->valid, 'handle' => 'GeneralKoski'])
            ->assertCreated();
        $chiCerca = User::create([
            'name' => 'bruno', 'display_name' => 'Bruno',
            'email' => 'bruno@example.test', 'password' => 'password123',
            'handle' => 'bruno',
        ]);

        foreach (['Generalkoski', 'generalkoski', 'GENERALKOSKI'] as $termine) {
            $this->actingAs($chiCerca)
                ->getJson("/api/users?q={$termine}")
                ->assertOk()
                ->assertJsonPath('data.0.handle', 'GeneralKoski');
        }
    }

    public function test_il_profilo_si_apre_con_qualsiasi_maiuscola(): void
    {
        $this->postJson('/api/register', [...$this->valid, 'handle' => 'GeneralKoski'])
            ->assertCreated();
        $chiGuarda = User::create([
            'name' => 'bruno', 'display_name' => 'Bruno',
            'email' => 'bruno@example.test', 'password' => 'password123',
            'handle' => 'bruno',
        ]);

        $this->actingAs($chiGuarda)
            ->getJson('/api/users/generalkoski')
            ->assertOk()
            ->assertJsonPath('data.handle', 'GeneralKoski');
    }

    /**
     * È con l'email che si recupera la password: col solo token, chi ne
     * aveva uno rubato metteva la sua e chiedeva il reset.
     */
    public function test_cambiare_email_chiede_la_password_attuale(): void
    {
        $anna = User::factory()->create(['email' => 'anna@example.test']);

        $this->actingAs($anna, 'sanctum')
            ->patchJson('/api/me', ['email' => 'ladro@example.test'])
            ->assertUnprocessable();
        $this->actingAs($anna, 'sanctum')
            ->patchJson('/api/me', ['email' => 'ladro@example.test', 'currentPassword' => 'sbagliata'])
            ->assertUnprocessable();
        $this->assertSame('anna@example.test', $anna->fresh()->email);

        $this->actingAs($anna, 'sanctum')
            ->patchJson('/api/me', ['email' => 'nuova@example.test', 'currentPassword' => 'password'])
            ->assertOk();
        $this->assertSame('nuova@example.test', $anna->fresh()->email);
    }

    /**
     * La risposta dice se la password e' giusta: senza limite, chi ha un
     * token rubato la indovina a forza bruta.
     */
    public function test_i_tentativi_di_cambiare_email_sono_limitati(): void
    {
        $anna = User::factory()->create(['email' => 'anna@example.test']);

        for ($i = 0; $i < 5; $i++) {
            $this->actingAs($anna, 'sanctum')
                ->patchJson('/api/me', ['email' => 'ladro@example.test', 'currentPassword' => "tentativo{$i}"])
                ->assertUnprocessable();
        }
        $this->actingAs($anna, 'sanctum')
            ->patchJson('/api/me', ['email' => 'ladro@example.test', 'currentPassword' => 'password'])
            ->assertStatus(429);
        $this->assertSame('anna@example.test', $anna->fresh()->email);

        // Gli interruttori di condivisione passano dalla stessa rotta.
        $this->actingAs($anna, 'sanctum')
            ->patchJson('/api/me', ['shareSteps' => true])
            ->assertOk();
    }

    /**
     * Senza email la password non si verifica: altrimenti 422 o 200 dicevano
     * se era giusta, fuori dal limitatore che conta solo le richieste con
     * `email`.
     */
    public function test_la_password_da_sola_non_dice_se_e_giusta(): void
    {
        $anna = User::factory()->create();

        $this->actingAs($anna, 'sanctum')
            ->patchJson('/api/me', ['currentPassword' => 'sbagliata'])
            ->assertOk();
        $this->actingAs($anna, 'sanctum')
            ->patchJson('/api/me', ['currentPassword' => 'password'])
            ->assertOk();
    }

    public function test_il_resto_del_profilo_non_chiede_la_password(): void
    {
        $anna = User::factory()->create();

        $this->actingAs($anna, 'sanctum')
            ->patchJson('/api/me', ['bio' => 'Ciao'])
            ->assertOk();
    }
}
