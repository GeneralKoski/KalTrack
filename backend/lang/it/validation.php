<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Validation Language Lines
    |--------------------------------------------------------------------------
    |
    | The following language lines contain the default error messages used by
    | the validator class. Some of these rules have multiple versions such
    | as the size rules. Feel free to tweak each of these messages here.
    |
    */

    'accepted' => "':attribute' deve essere accettato",
    'active_url' => "':attribute' non contiene un indirizzo email valido",
    'after' => 'Il campo deve essere successivo a :date',
    'after_or_equal' => 'Il campo deve essere successivo o uguale a :date',
    'alpha' => "':attribute' può contenere solamente lettere",
    'alpha_dash' => "':attribute' può contenere solamente lettere, numeri e trattini",
    'alpha_num' => "':attribute' può contenere solamente lettere e numeri",
    'array' => 'Il valore deve essere un array',
    'before' => "':attribute' deve essere una data antecedente a :date",
    'before_or_equal' => "':attribute' deve essere una data antecedente o uguale a :date",
    'between' => [
        'numeric' => "':attribute' deve essere compreso tra :min e :max",
        'file' => "':attribute' deve essere compreso tra :min e :max kilobytes",
        'string' => "':attribute' deve essere compreso tra :min and :max caratteri",
        'array' => "':attribute' deve essere compreso tra :min and :max elementi",
    ],
    'boolean' => 'Il campo deve essere vero o falso',
    'confirmed' => 'Il campo non corrisponde. ',
    'current_password' => 'La password attuale non è corretta.',
    'date' => "':attribute' non è una data valida",
    'date_equals' => "':attribute' deve essere uguale a :date",
    'date_format' => 'Il campo ha un formato data non valido', // :format
    'different' => "':attribute' e :other devono essere diversi",
    'digits' => "':attribute' deve essere lungo :digits caratteri",
    'digits_between' => "':attribute' deve essere compreso tra :min e :max caratteri",
    'dimensions' => "Le dimensioni immagine di ':attribute' non sono valide",
    'distinct' => "':attribute' contiene dei valori duplicati",
    'email' => 'Il campo deve essere un indirizzo email valido',
    'ends_with' => 'The :attribute must end with one of the following: :values',
    'enum' => 'Il campo non è valido',
    'exists' => "L'elemento ':attribute' selezionato non è valido",
    'file' => "':attribute' deve essere un file",
    'filled' => "':attribute' deve essere valorizzato",
    'gt' => [
        'numeric' => "':attribute' deve essere maggiore di :value",
        'file' => "':attribute' deve essere più grande di :value kilobytes",
        'string' => "':attribute' deve contenere più di :value caratteri",
        'array' => "':attribute' deve contenere più di :value elementi",
    ],
    'gte' => [
        'numeric' => "':attribute' deve essere maggiore o uguale di :value",
        'file' => "':attribute' deve essere maggiore o uguale a :value kilobytes",
        'string' => "':attribute' deve contenere almeno :value caratteri",
        'array' => "':attribute' deve contenere almeno :value elementi",
    ],
    'image' => "':attribute' deve essere un'immagine",
    'in' => 'Il valore selezionato non è valido',
    'in_array' => "':attribute' non esiste in :other",
    'integer' => 'Il campo deve essere un intero',
    'ip' => "':attribute' deve essere un indirizzo IP valido",
    'ipv4' => "':attribute' deve essere un indirizzo IPv4 valido",
    'ipv6' => "':attribute' deve essere un indirizzo IPv6 valido",
    'json' => "':attribute' deve contenere una stringa JSON valida",
    'lt' => [
        'numeric' => "':attribute' deve essere inferiore a :value",
        'file' => "':attribute' deve essere più piccolo di :value kilobytes",
        'string' => "':attribute' deve contenere meno di :value caratteri",
        'array' => "':attribute' deve contenere meno di :value elementi",
    ],
    'lte' => [
        'numeric' => "':attribute' deve essere inferiore o uguale a :value",
        'file' => "':attribute' deve essere minore o uguale a :value kilobytes",
        'string' => "':attribute' deve contenere non più di :value caratteri",
        'array' => "':attribute' deve contenere non più di :value elementi",
    ],
    'max' => [
        'numeric' => 'Il campo non può essere superiore a :max',
        'file' => 'Il campo non può essere più grande di :max kilobytes',
        'string' => 'Il campo non può essere più lungo di :max caratteri',
        'array' => 'Il campo non può contenere più di :max elementi',
    ],
    'mimes' => "':attribute' deve contenere un file di tipo: :values",
    'mimetypes' => "':attribute' deve contenere un file di tipo: :values",
    'min' => [
        'numeric' => "':attribute' deve essere almeno :min",
        'file' => "':attribute' deve essere almeno :min kilobyte",
        'string' => 'Il campo deve avere almeno :min caratteri',
        'array' => 'Il campo deve avere almeno :min elementi',
    ],
    'not_in' => "':attribute' selezionato non è valido",
    'not_regex' => 'Il formato del campo non è valido',
    'numeric' => 'Il campo deve essere un numero',
    'present' => "':attribute' deve essere presente",
    'regex' => 'Il formato del campo non è valido',
    'required' => 'Il campo è richiesto',
    'required_if' => 'Il campo è richiesto',
    'required_unless' => "':attribute' è richiesto salvo che :other sia in :values",
    'required_with' => "':attribute' è richiesto quando :values è presente",
    'required_with_all' => "':attribute' è richiesto quando sono presenti :values",
    'required_without' => "':attribute' è richiesto quando :values non è presente",
    'required_without_all' => "':attribute' è richiesto quanto nessuno di :values è presente",
    'same' => "':attribute' e :other devono corrispondere",
    'size' => [
        'numeric' => 'Il campo deve essere :size',
        'file' => 'Il campo deve essere :size kilobytes',
        'string' => 'Il campo deve essere di :size caratteri',
        'array' => 'Il campo deve contenere :size elementi',
    ],
    'starts_with' => "':attribute' deve cominciare con uno dei seguenti valori: :values",
    'string' => 'Il campo deve essere una stringa',
    'timezone' => "':attribute' deve essere una zona valida",
    'unique' => 'Valore già in uso',
    'uploaded' => "L'upload di ':attribute' è fallito",
    'url' => 'Il formato del campo non è valido',
    'uuid' => "':attribute' deve essere un UUID valido",
    'password' => [
        'letters' => 'Deve contenere almeno una lettera. ',
        'mixed' => 'Deve contenere almeno una lettera maiuscola e una minuscola. ',
        'numbers' => 'Deve contenere almeno un numero. ',
        'symbols' => 'Deve contenere almeno un simbolo. ',
        'uncompromised' => 'La password inserita non è sicura. Scegliene un altra più complicata. ',
    ],
    'decimal' => 'Il campo deve essere un numero decimale',
    /*
    |--------------------------------------------------------------------------
    | Custom Validation Language Lines
    |--------------------------------------------------------------------------
    |
    | Here you may specify custom validation messages for attributes using the
    | convention "attribute.rule" to name the lines. This makes it quick to
    | specify a specific custom language line for a given attribute rule.
    |
    */

    'custom' => [
        'handle' => [
            'regex' => 'Il nome utente può contenere solo lettere, numeri e underscore.',
            'unique' => 'Questo nome utente è già preso.',
            'self' => 'Non puoi aggiungere te stesso.',
        ],
    ],

    /*
    |--------------------------------------------------------------------------
    | Custom Validation Attributes
    |--------------------------------------------------------------------------
    |
    | The following language lines are used to swap our attribute placeholder
    | with something more reader friendly such as "E-Mail Address" instead
    | of "email". This simply helps us make our message more expressive.
    |
    */

    'attributes' => [],

    /*
    |--------------------------------------------------------------------------
    | Custom Rules dieffetech
    |--------------------------------------------------------------------------
    |
    | Imposta qui le regole di validazione custom
    |
    */

    'fiscal_code' => 'Il codice fiscale :value non è valido.',
];
