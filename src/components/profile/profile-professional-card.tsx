"use client";

import * as React from "react";
import { BriefcaseMedical, Loader2, MapPin, Sparkles, Video } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CityCombobox } from "@/components/ui/city-combobox";
import { isValidBrazilCity } from "@/shared/locale/brazil/cities";
import { BRAZIL_UF_LIST, DIRECTORY_APPROACHES, DIRECTORY_SPECIALTIES, type DirectoryModality } from "@/modules/directory/domain/directory-utils";
import { masks } from "@/shared/validation/masks";

interface ProfileProfessionalCardProps {
  directoryListed: boolean;
  professionalTitle: string;
  onProfessionalTitleChange: (v: string) => void;
  professionalRegistry: string;
  onProfessionalRegistryChange: (v: string) => void;
  priceInput: string;
  onPriceInputChange: (v: string) => void;
  modality: DirectoryModality;
  onModalityChange: (v: DirectoryModality) => void;
  approach: string;
  onApproachChange: (v: string) => void;
  city: string;
  onCityChange: (v: string) => void;
  state: string;
  onStateChange: (v: string) => void;
  bookingDescription: string;
  onBookingDescriptionChange: (v: string) => void;
  specialties: string[];
  onToggleSpecialty: (spec: string) => void;
  savingProfessional: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

export function ProfileProfessionalCard({
  directoryListed,
  professionalTitle,
  onProfessionalTitleChange,
  professionalRegistry,
  onProfessionalRegistryChange,
  priceInput,
  onPriceInputChange,
  modality,
  onModalityChange,
  approach,
  onApproachChange,
  city,
  onCityChange,
  state,
  onStateChange,
  bookingDescription,
  onBookingDescriptionChange,
  specialties,
  onToggleSpecialty,
  savingProfessional,
  onSubmit,
}: ProfileProfessionalCardProps) {
  return (
    <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-lg font-bold text-[#0F1D3A]">
              <BriefcaseMedical className="h-4.5 w-4.5 text-[#005EFF]" />
              Dados profissionais na Vitrine
            </CardTitle>
            <CardDescription className="text-[#51607A]">
              Edite as informações que os pacientes veem na página de Psicólogos e na sua agenda online.
            </CardDescription>
          </div>
          <Badge
            variant="outline"
            className={`rounded-full text-xs font-medium ${
              directoryListed ? "border-[#0D9488]/30 bg-[#ECFDFB] text-[#0F766E]" : "border-[#DFE6F2] bg-[#F5F8FD] text-[#51607A]"
            }`}
          >
            {directoryListed ? "Visível na Vitrine" : "Oculto na Vitrine"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={onSubmit}
          className="space-y-5"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label
                htmlFor="prof-title"
                className="text-xs font-semibold text-[#0F1D3A]"
              >
                Título profissional
              </Label>
              <Input
                id="prof-title"
                value={professionalTitle}
                onChange={(e) => onProfessionalTitleChange(masks.professionalTitle(e.target.value))}
                placeholder="Ex: Psicólogo Clínico"
                className="h-10 rounded-xl"
                maxLength={100}
              />
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="prof-registry"
                className="text-xs font-semibold text-[#0F1D3A]"
              >
                Registro (CRP)
              </Label>
              <Input
                id="prof-registry"
                value={professionalRegistry}
                onChange={(e) => onProfessionalRegistryChange(masks.professionalRegistry(e.target.value))}
                placeholder="Ex: CRP 03/12345"
                className="discreet-blur h-10 rounded-xl"
                maxLength={30}
              />
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="prof-price"
                className="text-xs font-semibold text-[#0F1D3A]"
              >
                Valor da consulta (R$)
              </Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#51607A]">R$</span>
                <Input
                  id="prof-price"
                  inputMode="numeric"
                  value={priceInput}
                  onChange={(e) => onPriceInputChange(masks.sessionPrice(e.target.value))}
                  placeholder="180,00"
                  className="discreet-blur h-10 rounded-xl pl-9"
                />
              </div>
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
                htmlFor="prof-city"
                className="text-xs font-semibold text-[#0F1D3A]"
              >
                Cidade
              </Label>
              <CityCombobox
                id="prof-city"
                value={city}
                onChange={onCityChange}
                uf={state === "NONE" ? null : state}
                placeholder="Escolha ou digite a cidade"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-[#0F1D3A]">Estado</Label>
              <Select
                value={state}
                onValueChange={(nextUf) => {
                  onStateChange(nextUf);
                  if (nextUf !== "NONE" && city && !isValidBrazilCity(city, nextUf)) {
                    onCityChange("");
                  }
                }}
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

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label
                htmlFor="prof-bio"
                className="text-xs font-semibold text-[#0F1D3A]"
              >
                Apresentação para pacientes
              </Label>
              <span className="text-[11px] text-[#51607A]">{bookingDescription.length}/400</span>
            </div>
            <textarea
              id="prof-bio"
              rows={3}
              value={bookingDescription}
              onChange={(e) => onBookingDescriptionChange(masks.bookingDescription(e.target.value).slice(0, 400))}
              placeholder="Conte brevemente como funciona seu atendimento, sua experiência e para quem é indicado."
              maxLength={400}
              className="w-full rounded-xl border border-[#DFE6F2] bg-white px-3 py-2.5 text-sm text-[#0F1D3A] placeholder:text-[#51607A]/60 focus:border-[#005EFF] focus:outline-none focus:ring-2 focus:ring-[#005EFF]/20"
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-[#0F1D3A]">Temas e especialidades que você atende ({specialties.length}/6)</Label>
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
              disabled={savingProfessional}
              className="h-10 w-full rounded-xl bg-[#005EFF] px-6 font-semibold text-white hover:bg-[#004AD4] sm:w-auto"
            >
              {savingProfessional ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Salvando...
                </>
              ) : (
                "Salvar dados profissionais"
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
