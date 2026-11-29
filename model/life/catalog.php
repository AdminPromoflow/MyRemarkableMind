<?php
declare(strict_types=1);

final class LifeCatalog
{
    public static function defaults(): array
    {
        $types = [];
        foreach ([['relationship','Vínculos','Relationships'],['area','Áreas de mi vida','Life areas'],['situation','Situaciones','Situations'],['trigger','Triggers','Triggers'],['personal','Temas personales','Personal topics']] as [$id,$name,$en]) {
            $types[] = ['id'=>$id,'name'=>$name,'name_en'=>$en,'archived'=>false];
        }
        // Stable keys keep old observations meaningful when labels are edited.
        $families = [
            ['happy','Felicidad','Happiness','#D5A037',[
                ['Alegre','Joyful',[['Liberado','Free'],['Eufórico','Elated']]],
                ['Interesado','Interested',[['Entretenido','Amused'],['Curioso','Curious']]],
                ['Orgulloso','Proud',[['Importante','Important'],['Seguro','Confident']]],
                ['Aceptado','Accepted',[['Respetado','Respected'],['Satisfecho','Satisfied']]],
                ['Poderoso','Powerful',[['Valiente','Brave'],['Provocativo','Provocative']]],
                ['Pacífico','Peaceful',[['Cariñoso','Loving'],['Esperanzado','Hopeful']]],
                ['Íntimo','Intimate',[['Sensible','Sensitive'],['Bromista','Playful']]],
                ['Optimista','Optimistic',[['Abierto','Open'],['Inspirado','Inspired']]],
            ]],
            ['sad','Tristeza','Sadness','#8E78B8',[
                ['Culpable','Guilty',[['Arrepentido','Remorseful'],['Avergonzado','Ashamed']]],
                ['Abandonado','Abandoned',[['Ignorado','Ignored'],['Victimizado','Victimized']]],
                ['Desesperado','Despairing',[['Desvalido','Powerless'],['Vulnerable','Vulnerable']]],
                ['Deprimido','Depressed',[['Melancólico','Melancholic'],['Vacío','Empty']]],
                ['Solo','Lonely',[['Desamparado','Forsaken'],['Aislado','Isolated']]],
                ['Aburrido','Bored',[['Apático','Apathetic'],['Indiferente','Indifferent']]],
            ]],
            ['fear','Miedo','Fear','#727D91',[
                ['Asustado','Scared',[['Espantado','Frightened'],['Aterrado','Terrified']]],
                ['Ansioso','Anxious',[['Preocupado','Worried'],['Agobiado','Overwhelmed']]],
                ['Inseguro','Insecure',[['Inferior','Inferior'],['Insuficiente','Inadequate']]],
                ['Sumiso','Submissive',[['Insignificante','Insignificant'],['Inútil','Worthless']]],
                ['Rechazado','Rejected',[['Alienado','Alienated'],['Marginado','Excluded']]],
                ['Humillado','Humiliated',[['Ridiculizado','Ridiculed'],['Irrespetado','Disrespected']]],
            ]],
            ['anger','Ira','Anger','#C96883',[
                ['Herido','Hurt',[['Apenado','Embarrassed'],['Devastado','Devastated']]],
                ['Amenazado','Threatened',[['Atacado','Attacked'],['Celoso','Jealous']]],
                ['Lleno de odio','Hateful',[['Resentido','Resentful'],['Ultrajado','Violated']]],
                ['Loco','Mad',[['Furioso','Furious'],['Rabioso','Enraged']]],
                ['Agresivo','Aggressive',[['Provocador','Provoking'],['Hostil','Hostile']]],
                ['Frustrado','Frustrated',[['Enfurecido','Infuriated'],['Irritado','Irritated']]],
                ['Distante','Distant',[['Introvertido','Withdrawn'],['Desconfiado','Suspicious']]],
                ['Crítico','Critical',[['Escéptico','Skeptical'],['Sarcástico','Sarcastic']]],
            ]],
            ['disgust','Asco','Disgust','#47957D',[
                ['Disconforme','Disapproving',[['Moralista','Judgmental'],['Reacio','Reluctant']]],
                ['Decepcionado','Disappointed',[['Repugnante','Appalled'],['Revoltoso','Revolted']]],
                ['Horrible','Awful',[['Asco','Nauseated'],['Odioso','Detestable']]],
                ['Abstinencia','Avoidant',[['Aversión','Aversion'],['Vacilante','Hesitant']]],
            ]],
            ['surprise','Sorpresa','Surprise','#B19A29',[
                ['Sorprendido','Startled',[['Conmocionado','Shocked'],['Abatido','Dismayed']]],
                ['Confundido','Confused',[['Desilusionado','Disillusioned'],['Perplejo','Perplexed']]],
                ['Asombrado','Amazed',[['Estupefacto','Astonished'],['Impresionado','Impressed']]],
                ['Entusiasmado','Excited',[['Entusiasta','Eager'],['Enérgico','Energetic']]],
            ]],
        ];
        $aspects = [];
        foreach ($families as [$key,$name,$en,$color,$children]) {
            $root = 'emotion-'.$key;
            $aspects[] = ['id'=>$root,'parent_id'=>null,'name'=>$name,'name_en'=>$en,'color'=>$color,'archived'=>false];
            foreach ($children as $i=>[$label,$english,$leaves]) {
                $id = $root.'-'.$i;
                $aspects[] = ['id'=>$id,'parent_id'=>$root,'name'=>$label,'name_en'=>$english,'color'=>$color,'archived'=>false];
                foreach ($leaves as $j=>[$label,$english]) $aspects[] = ['id'=>$id.'-'.$j,'parent_id'=>$id,'name'=>$label,'name_en'=>$english,'color'=>$color,'archived'=>false];
            }
        }
        return ['types'=>$types,'aspects'=>$aspects];
    }
}
