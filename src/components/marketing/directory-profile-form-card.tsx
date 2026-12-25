"use client";

import * as React from "react";
import { Loader2, MapPin, ShieldCheck, Sparkles, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { BRAZIL_UF_LIST, DIRECTORY_APPROACHES, DIRECTORY_SPECIALTIES, type DirectoryModality } from "@/modules/directory/domain/directory-utils";

interface DirectoryProfileFormCardProps {
  directoryListed: boolean;
  onDirectoryListedChange: (checked: boolean) => void;
  vitrineTermsAccepted: boolean;
  onVitrineTermsAcceptedChange: (checked: boolean) => void;
  acceptingNewPatients: boolean;
  onAcceptingNewPatientsChange: (checked: boolean) => void;
  commissionOptIn: boolean;
  onCommissionOptInChange: (checked: boolean) => void;
  canPublish: boolean;
  publishReason?: string;
  commissionPercent: number;
  payoutPercent: number;
  modality: DirectoryModality;
  onModalityChange: (v: DirectoryModality) => void;
  approach: string;
  onApproachChange: (v: string) => void;
  city: string;
  onCityChange: (v: string) => void;
  state: string;
  onStateChange: (v: string) => void;
  specialties: string[];
  onToggleSpecialty: (item: string) => void;
  saving: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

export function DirectoryProfileFormCard({
  directoryListed,
  onDirectoryListedChange,
  vitrineTermsAccepted,
  onVitrineTermsAcceptedChange,
  acceptingNewPatients,
  onAcceptingNewPatientsChange,
  commissionOptIn,
  onCommissionOptInChange,
  canPublish,
  publishReason,
  commissionPercent,
  payoutPercent,
  modality,
  onModalityChange,
  approach,
  onApproachChange,
  city,
  onCityChange,
  state,
  onStateChange,
  specialties,
  onToggleSpecialty,
  saving,
  onSubmit,
}: DirectoryProfileFormCardProps) {
  return (
    <Card className="rounded-2xl border-[#DFE6F2] shadow-xs lg:col-span-7">
      <CardHeader className="pb-4">
        <CardTitle className="text-lg font-bold text-[#0F1D3A]">Seu perfil na busca de psicólogos</CardTitle>
        <CardDescription className="text-[#51607A]">
          Defina como os pacientes encontram você quando procuram atendimento no Psiquia ou no Google.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={onSubmit}
          className="space-y-6"
        >
          <div className="divide-y divide-[#DFE6F2] rounded-2xl border border-[#DFE6F2] bg-[#F5F8FD]/70">
            <div className="flex items-center justify-between gap-4 p-4">
              <div className="space-y-0.5">
                <Label
                  htmlFor="directoryListed"
                  className="text-sm font-semibold text-[#0F1D3A]"
                >
                  Mostrar meu perfil na Vitrine de Psicólogos
                </Label>
                <p className="text-xs leading-relaxed text-[#51607A]">
                  Exibe seu nome, CRP, especialidades e um botão para agendar direto nos seus horários livres.
                </p>
                {!canPublish && publishReason && (
                  <p className="pt-1 text-xs font-medium text-amber-800">{publishReason}</p>
                )}
              </div>
              <Switch
                id="directoryListed"
                checked={directoryListed}
                disabled={!canPublish}
                onCheckedChange={(checked) => {
                  onDirectoryListedChange(checked);
                  if (checked) {
                    onCommissionOptInChange(true);
                  }
                }}
              />
            </div>

            {directoryListed && (
              <div className="space-y-3 bg-[#F5F8FD] p-4">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#005EFF]" />
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[#0F1D3A]">Termo de Aceitação — Vitrine Psiquia</p>
                    <p className="text-xs leading-relaxed text-[#51607A]">
                      Antes de publicar seu perfil na Vitrine de Psicólogos, confira como funciona o procedimento:
                    </p>
                  </div>
                </div>

                <ul className="list-disc space-y-1.5 pl-6 text-xs leading-relaxed text-[#51607A]">
                  <li>
                    <strong className="text-[#0F1D3A]">Exposição do perfil:</strong> seu nome, foto, CRP verificado,
                    especialidades, abordagem, valor da sessão e horários livres ficarão visíveis publicamente na
                    página de Psicólogos para novos pacientes.
                  </li>
                  <li>
                    <strong className="text-[#0F1D3A]">Validação automática da agenda:</strong> ao escolher um
                    horário, o sistema valida automaticamente seus dias de atendimento, bloqueios (como almoço e
                    feriados) e consultas já marcadas, evitando conflitos. A sessão entra direto na sua agenda com
                    nome completo e e-mail verificados do paciente.
                  </li>
                  <li>
                    <strong className="text-[#0F1D3A]">
                      Comissão de {commissionPercent}% apenas na 1ª consulta:
                    </strong>{" "}
                    enquanto seu perfil estiver listado na Vitrine, para cada paciente novo sem registro anterior
                    válido com você (mesmo quando agendar pelo seu link direto), {commissionPercent}% do valor da
                    primeira sessão será destinado como comissão ao Psiquia (e {payoutPercent}% fica com você). A
                    partir da 2ª sessão do mesmo paciente, <strong>100% do valor é seu</strong>. Caso você altere
                    seu plano, a taxa acompanha automaticamente o plano ativo na data do agendamento (20% no Pro e
                    15% no Ultra). A comissão não é devolvida por cancelamento, remarcação ou qualquer ação do
                    psicólogo.
                  </li>
                  <li>
                    <strong className="text-[#0F1D3A]">Reembolso da 1ª consulta:</strong> o paciente recebe o valor pago
                    menos a comissão, e você devolve apenas a sua parte. Exemplo: em uma consulta de R$ 200,00, o
                    reembolso é de R$ {2 * payoutPercent},00 e a comissão de R$ {2 * commissionPercent},00 fica com a
                    plataforma. Reembolsos integrais por falha da plataforma ou exigência legal são exceções.
                  </li>
                </ul>

                <div className="rounded-xl border border-[#DFE6F2] bg-white p-3 text-xs leading-relaxed text-[#51607A]">
                  <strong className="text-[#0F1D3A]">O que é registro anterior válido:</strong> paciente ou consulta que
                  você cadastrou no Psiquia ANTES de o seu perfil entrar na Vitrine, ou consulta dele com você já paga
                  pela plataforma. Pacientes que já eram seus, mas não foram cadastrados antes, são tratados como novos e
                  a primeira consulta agendada pelo link público ou pela Vitrine tem comissão. Cadastrar depois não
                  isenta. Cadastre seus pacientes, de preferência com CPF, ANTES de entrar na Vitrine.
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#005EFF]/25 bg-white p-3 text-xs text-[#0F1D3A]">
                  <input
                    type="checkbox"
                    checked={vitrineTermsAccepted}
                    onChange={(e) => onVitrineTermsAcceptedChange(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#005EFF]"
                  />
                  <span className="leading-relaxed">
                    Li e concordo que meu perfil fique exposto na Vitrine do Psiquia, que os agendamentos validem
                    meus horários livres e entrem automaticamente na minha agenda, confirmo que já cadastrei meus
                    pacientes atuais no Psiquia ou aceito a comissão sobre eles, e aceito a comissão de{" "}
                    <strong>{commissionPercent}% sobre a primeira consulta</strong> de cada paciente novo sem
                    histórico anterior válido (acompanhando o plano ativo: 20% no Pro ou 15% no Ultra). Estou ciente de que essa comissão não é
                    devolvida por nenhuma decisão minha, inclusive cancelamento ou reembolso.
                  </span>
                </label>
              </div>
            )}

            <div className="flex items-center justify-between gap-4 p-4">
              <div className="space-y-0.5">
                <Label
                  htmlFor="acceptingNewPatients"
                  className="text-sm font-semibold text-[#0F1D3A]"
                >
                  Estou aceitando novos pacientes
                </Label>
                <p className="text-xs leading-relaxed text-[#51607A]">
                  Pause temporariamente quando sua agenda estiver cheia, sem perder suas informações.
                </p>
              </div>
              <Switch
                id="acceptingNewPatients"
                checked={acceptingNewPatients}
                onCheckedChange={onAcceptingNewPatientsChange}
              />
            </div>

            <div className="flex items-center justify-between gap-4 p-4">
              <div className="space-y-0.5">
                <Label
                  htmlFor="commissionOptIn"
                  className="text-sm font-semibold text-[#0F1D3A]"
                >
                  Participar da Vitrine do Psiquia ({commissionPercent}% só na 1ª consulta)
                </Label>
                <p className="text-xs leading-relaxed text-[#51607A]">
                  Enquanto seu perfil estiver listado na Vitrine, a contribuição de {commissionPercent}% (20% no
                  Pro, 15% no Ultra) vale apenas na 1ª consulta paga de pacientes novos sem histórico anterior
                  válido com você, inclusive pelo link direto. A partir da 2ª sessão, 100% do valor é seu.
                </p>
              </div>
              <Switch
                id="commissionOptIn"
                checked={commissionOptIn}
                onCheckedChange={onCommissionOptInChange}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-[#0F1D3A]">Como você atende</Label>
              <Select
                value={modality}
                onValueChange={(v) => onModalityChange(v as DirectoryModality)}
              >
                <SelectTrigger className="h-10 w-full rounded-xl">
                  <div className="flex min-w-0 items-center gap-2">
                    <Video className="h-3.5 w-3.5 shrink-0 text-[#005EFF]" />
                    <SelectValue />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ONLINE">Online (Todo o Brasil)</SelectItem>
                  <SelectItem value="PRESENCIAL">Presencial</SelectItem>
                  <SelectItem value="AMBOS">Online e Presencial</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-[#0F1D3A]">Abordagem clínica</Label>
              <Select
                value={approach}
                onValueChange={onApproachChange}
              >
                <SelectTrigger className="h-10 w-full rounded-xl">
                  <div className="flex min-w-0 items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#005EFF]" />
                    <SelectValue placeholder="Escolha sua abordagem" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Prefiro não informar</SelectItem>
                  {DIRECTORY_APPROACHES.map((item) => (
                    <SelectItem
                      key={item}
                      value={item}
                    >
                      {item}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="city"
                className="text-xs font-semibold text-[#0F1D3A]"
              >
                Cidade
              </Label>
              <Input
                id="city"
                value={city}
                onChange={(e) => onCityChange(e.target.value)}
                placeholder="Ex: São Paulo, Belo Horizonte, Salvador"
                className="h-10 rounded-xl"
                maxLength={60}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-[#0F1D3A]">Estado</Label>
              <Select
                value={state}
                onValueChange={onStateChange}
              >
                <SelectTrigger className="h-10 w-full rounded-xl">
                  <div className="flex min-w-0 items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#005EFF]" />
                    <SelectValue placeholder="Escolha o estado" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Prefiro não informar</SelectItem>
                  {BRAZIL_UF_LIST.map((uf) => (
                    <SelectItem
                      key={uf}
                      value={uf}
                    >
                      {uf}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-[#0F1D3A]">Temas e demandas que você atende ({specialties.length}/6)</Label>
              <span className="text-xs text-[#51607A]">Toque para agendar</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {DIRECTORY_SPECIALTIES.map((spec) => {
                const active = specialties.includes(spec);
                return (
                  <button
                    key={spec}
                    type="button"
                    onClick={() => onToggleSpecialty(spec)}
                    className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? "border-[#005EFF] bg-[#005EFF] text-white"
                        : "border-[#DFE6F2] bg-white text-[#51607A] hover:border-[#005EFF]/40 hover:text-[#0F1D3A]"
                    }`}
                  >
                    {spec}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end border-t border-[#DFE6F2] pt-4">
            <Button
              type="submit"
              disabled={saving}
              className="h-10 w-full rounded-xl bg-[#005EFF] px-6 font-semibold text-white hover:bg-[#004AD4] sm:w-auto"
            >
              {saving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Salvando...
                </>
              ) : (
                "Salvar alterações"
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
