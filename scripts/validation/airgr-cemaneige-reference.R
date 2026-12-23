# Cas de référence airGR pour le recoupement de CemaNeige-GR4J HydroR (V6.4).
#
# Utilisation (R ≥ 4, package airGR installé, ici 1.7.9 compilé depuis ses sources) :
#   Rscript scripts/validation/airgr-cemaneige-reference.R <dossier de sortie> [<dossier des forçages CAMELS> [fixture.json]]
# Le dossier CAMELS contient les forcage_<id>.csv (date;pluie;temperature) de scripts/validation/caravan-extraction.py.
# Sorties : <cas>.csv (sorties journalières), <cas>.json (paramètres, période, bandes), <cas>_forcing.csv,
# calage_L0123002_KGE.json ; avec un troisième argument, extrait réduit pour le test de non-régression
# src/__tests__/fixtures/airgr/cemaneige-gr4j-airgr-1.7.9.json.
# Comparaison : npx tsx scripts/validation/airgr-cemaneige-recoupement.mts <dossier de sortie>
suppressPackageStartupMessages(library(airGR))
args <- commandArgs(trailingOnly = TRUE)
outdir <- args[1]; camels <- if (length(args) >= 2) args[2] else NA; fixture <- if (length(args) >= 3) args[3] else NA
dir.create(outdir, showWarnings = FALSE, recursive = TRUE)
cat("airGR", as.character(packageVersion("airGR")), "\n")
vec <- function(x) paste0("[", paste(sprintf("%.12g", x), collapse = ","), "]")
jnum <- function(x) if (is.null(x) || all(is.na(x))) "null" else if (length(x) == 1) sprintf("%.17g", x) else paste0("[", paste(sprintf("%.17g", x), collapse = ","), "]")

run_case <- function(dates, P, T, E, param, hypso, zin, nl, iwu, irun) {
  inp <- CreateInputsModel(RunModel_CemaNeigeGR4J, DatesR = dates, Precip = P, PotEvap = E, TempMean = T,
    HypsoData = hypso, ZInputs = zin, NLayers = nl, verbose = FALSE)
  ro <- suppressWarnings(CreateRunOptions(RunModel_CemaNeigeGR4J, InputsModel = inp, IndPeriod_WarmUp = iwu,
    IndPeriod_Run = irun, Outputs_Sim = "all"))
  list(inp = inp, ro = ro, out = RunModel_CemaNeigeGR4J(inp, ro, Param = param))
}
snow_mean <- function(out, what) Reduce(`+`, lapply(out$CemaNeigeLayers, function(l) l[[what]])) / length(out$CemaNeigeLayers)

write_case <- function(name, dates, P, T, E, param, hypso, zin, nl, iwu, irun) {
  r <- run_case(dates, P, T, E, param, hypso, zin, nl, iwu, irun)
  out <- r$out
  df <- data.frame(date = format(out$DatesR, "%Y-%m-%d"), Precip = out$Precip, PliqAndMelt = snow_mean(out, "PliqAndMelt"),
    Melt = snow_mean(out, "Melt"), Psol = snow_mean(out, "Psol"), SnowPack = snow_mean(out, "SnowPack"),
    Prod = out$Prod, Rout = out$Rout, AExch = out$AExch, Qsim = out$Qsim)
  write.table(df, file.path(outdir, paste0(name, ".csv")), sep = ";", row.names = FALSE, quote = FALSE)
  zl <- if (is.null(r$inp$ZLayers)) NA else r$inp$ZLayers
  meta <- sprintf('{"name":"%s","params":%s,"hypso":%s,"zInputs":%s,"nLayers":%d,"zLayers":%s,"meanAnSolidPrecip":%s,"warmupStart":%d,"warmupEnd":%d,"runStart":%d,"runEnd":%d,"nTotal":%d}',
    name, jnum(param), jnum(hypso), jnum(zin), nl, jnum(zl), jnum(r$ro$MeanAnSolidPrecip),
    if (identical(iwu, 0L)) 0L else min(iwu), if (identical(iwu, 0L)) 0L else max(iwu), min(irun), max(irun), length(P))
  writeLines(meta, file.path(outdir, paste0(name, ".json")))
  write.table(data.frame(date = format(dates, "%Y-%m-%d"), P = P, T = T, E = E), file.path(outdir, paste0(name, "_forcing.csv")),
    sep = ";", row.names = FALSE, quote = FALSE)
  cat(sprintf("%s : %d j, Qsim moyen %.4f, part solide %.3f, Gseuil %.1f mm\n", name, length(irun), mean(out$Qsim),
    sum(df$Psol) / sum(df$Precip), 0.9 * r$ro$MeanAnSolidPrecip[1]))
  invisible(r)
}

# --- L0123002 (bassin d'exemple airGR : Snowy River at Orroral Valley Homestead, Australie) ---
data(L0123002)
d <- BasinObs$DatesR
H <- BasinInfo$HypsoData
iwu <- seq(which(format(d, "%Y-%m-%d") == "1990-01-01"), which(format(d, "%Y-%m-%d") == "1990-12-31"))
irun <- seq(which(format(d, "%Y-%m-%d") == "1991-01-01"), length(d))
ex <- c(408.774, 2.646, 131.264, 1.174, 0.962, 2.249)  # paramètres de l'exemple de la documentation airGR
write_case("L0123002_ex_5bandes", d, BasinObs$P, BasinObs$T, BasinObs$E, ex, H, median(H), 5L, iwu, irun)
write_case("L0123002_ex_1bande", d, BasinObs$P, BasinObs$T, BasinObs$E, ex, H, H[51], 1L, iwu, irun)
write_case("L0123002_ex_3bandes_zin1000", d, BasinObs$P, BasinObs$T, BasinObs$E, ex, H, 1000, 3L, iwu, irun)
write_case("L0123002_ex_10bandes_zin2200", d, BasinObs$P, BasinObs$T, BasinObs$E, ex, H, 2200, 10L, iwu, irun)
write_case("L0123002_haute_montagne", d, BasinObs$P, BasinObs$T - 6, BasinObs$E, ex, H + 2500, 3000, 5L, iwu, irun)
write_case("L0123002_cnx1_0_cnx2_20", d, BasinObs$P, BasinObs$T, BasinObs$E, c(ex[1:4], 0, 20), H, median(H), 5L, iwu, irun)
write_case("L0123002_cnx1_1_cnx2_0.5", d, BasinObs$P, BasinObs$T, BasinObs$E, c(ex[1:4], 1, 0.5), H, median(H), 5L, iwu, irun)
write_case("L0123002_froid_sans_miseenroute", d, BasinObs$P, BasinObs$T - 8, BasinObs$E, c(350, 0, 90, 1.7, 0.5, 4), H, median(H), 5L, 0L, seq_along(d))

# --- Calage airGR (Michel, critère KGE) sur L0123002, 5 bandes ---
inp <- CreateInputsModel(RunModel_CemaNeigeGR4J, DatesR = d, Precip = BasinObs$P, PotEvap = BasinObs$E, TempMean = BasinObs$T,
  HypsoData = H, ZInputs = median(H), NLayers = 5, verbose = FALSE)
ro <- suppressWarnings(CreateRunOptions(RunModel_CemaNeigeGR4J, InputsModel = inp, IndPeriod_WarmUp = iwu, IndPeriod_Run = irun))
ic <- CreateInputsCrit(ErrorCrit_KGE, InputsModel = inp, RunOptions = ro, Obs = BasinObs$Qmm[irun])
co <- CreateCalibOptions(RunModel_CemaNeigeGR4J, FUN_CALIB = Calibration_Michel)
t0 <- Sys.time()
cal <- Calibration_Michel(inp, ro, ic, co, FUN_MOD = RunModel_CemaNeigeGR4J, verbose = FALSE)
dt <- as.numeric(Sys.time() - t0, units = "secs")
cat(sprintf("CALAGE KGE param=%s crit=%.6f n_runs=%d temps=%.2fs\n", paste(sprintf("%.6g", cal$ParamFinalR), collapse = ","),
  cal$CritFinal, cal$NRuns, dt))
writeLines(sprintf('{"crit":"KGE","params":%s,"value":%.10g,"nRuns":%d,"seconds":%.2f}', jnum(cal$ParamFinalR), cal$CritFinal, cal$NRuns, dt),
  file.path(outdir, "calage_L0123002_KGE.json"))
write.table(data.frame(date = format(d, "%Y-%m-%d"), Qmm = BasinObs$Qmm), file.path(outdir, "L0123002_obs.csv"), sep = ";",
  row.names = FALSE, quote = FALSE)

# --- Bassins CAMELS enneigés (ERA5-Land, une bande, sans courbe hypsométrique) ---
if (!is.na(camels)) {
  for (id in c("11264500", "06280300", "13011900")) {
    f <- read.table(file.path(camels, paste0("forcage_", id, ".csv")), sep = ";", header = TRUE, comment.char = "#",
      colClasses = c("character", "numeric", "numeric"))
    k <- which(f$date >= "2001-01-01" & f$date <= "2012-12-31")
    f <- f[k, ]
    dd <- as.POSIXct(f$date, tz = "UTC")
    E <- PE_Oudin(JD = as.POSIXlt(dd)$yday + 1, Temp = f$temperature, Lat = 45, LatUnit = "deg")
    write_case(paste0("camels_", id), dd, f$pluie, f$temperature, E, c(500, -1, 150, 2, 0.5, 4), NULL, NULL, 1L,
      which(f$date == "2001-01-01"):which(f$date == "2001-12-31"), which(f$date == "2002-01-01"):nrow(f))
  }
}

# --- Extrait pour le test de non-régression ---
# Forçage ERA5-Land du bassin CAMELS 06280300 (2001–2003), redistribuable sous la licence Copernicus avec mention ;
# courbe hypsométrique SYNTHÉTIQUE (déclarée comme telle) pour exercer les bandes d'altitude : les jeux d'exemple
# d'airGR ne sont pas redistribués dans le dépôt.
if (!is.na(fixture)) {
  f <- read.table(file.path(camels, "forcage_06280300.csv"), sep = ";", header = TRUE, comment.char = "#",
    colClasses = c("character", "numeric", "numeric"))
  f <- f[f$date >= "2001-01-01" & f$date <= "2003-12-31", ]
  dd <- as.POSIXct(f$date, tz = "UTC"); P <- f$pluie; T <- f$temperature
  E <- round(PE_Oudin(JD = as.POSIXlt(dd)$yday + 1, Temp = T, Lat = 44.5, LatUnit = "deg"), 4)
  Hs <- round(1900 + 1700 * (seq(0, 100) / 100)^0.8, 1)  # courbe synthétique, 1 900 à 3 600 m
  iwu <- 1:365; irun <- 366:length(P)
  cas <- list(
    list(id = "cinq_bandes_entree_mediane", param = c(408.774, 2.646, 131.264, 1.174, 0.962, 2.249), zin = Hs[51], nl = 5L, hy = Hs),
    list(id = "une_bande_sans_courbe", param = c(500, -1, 150, 2, 0.5, 4), zin = NULL, nl = 1L, hy = NULL),
    list(id = "trois_bandes_entree_2000m", param = c(300, 0.5, 80, 1.5, 0.2, 6), zin = 2000, nl = 3L, hy = Hs),
    list(id = "dix_bandes_cnx1_0_cnx2_20", param = c(800, -2, 300, 3, 0, 20), zin = 3000, nl = 10L, hy = Hs))
  js <- character(0)
  for (c in cas) {
    r <- run_case(dd, P, T, E, c$param, c$hy, c$zin, c$nl, iwu, irun)
    o <- r$out
    js <- c(js, sprintf('{"id":"%s","params":{"x1":%.17g,"x2":%.17g,"x3":%.17g,"x4":%.17g,"cnx1":%.17g,"cnx2":%.17g},"hypso":%s,"zInputs":%s,"nLayers":%d,"zLayers":%s,"meanAnSolidPrecip":%.17g,"q":%s,"snowPack":%s,"pliqAndMelt":%s}',
      c$id, c$param[1], c$param[2], c$param[3], c$param[4], c$param[5], c$param[6], if (is.null(c$hy)) "false" else "true",
      jnum(c$zin), c$nl, jnum(r$inp$ZLayers), r$ro$MeanAnSolidPrecip[1], vec(o$Qsim), vec(snow_mean(o, "SnowPack")),
      vec(snow_mean(o, "PliqAndMelt"))))
  }
  hdr <- sprintf('{"source":"airGR %s (INRAE, GPL-2), RunModel_CemaNeigeGR4J, Outputs_Sim = all, R %s","forcing":"ERA5-Land (Copernicus C3S), moyennes de bassin Caravan-MultiMet v1.1, bassin CAMELS 06280300, 2001-2003 ; contient des informations modifiées du service Copernicus sur le changement climatique ; ETP PE_Oudin (latitude 44,5°)","hypsoNote":"courbe hypsométrique SYNTHÉTIQUE 1900 + 1700 * (k/100)^0.8 m, sans lien avec le bassin","script":"scripts/validation/airgr-cemaneige-reference.R","start":"%s","warmupDays":365,"hypso":%s,"p":%s,"t":%s,"e":%s,"cases":[%s]}',
    as.character(packageVersion("airGR")), paste(R.version$major, R.version$minor, sep = "."), f$date[1],
    jnum(Hs), vec(P), vec(T), vec(E), paste(js, collapse = ","))
  writeLines(hdr, fixture)
  cat("Extrait écrit :", fixture, "\n")
}
