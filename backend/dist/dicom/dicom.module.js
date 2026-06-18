"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DicomModule = void 0;
const common_1 = require("@nestjs/common");
const dicom_controller_1 = require("./dicom.controller");
const pacs_service_1 = require("./services/pacs.service");
const deidentification_service_1 = require("./services/deidentification.service");
let DicomModule = class DicomModule {
};
exports.DicomModule = DicomModule;
exports.DicomModule = DicomModule = __decorate([
    (0, common_1.Module)({
        controllers: [dicom_controller_1.DicomController],
        providers: [pacs_service_1.PacsService, deidentification_service_1.DeidentificationService],
        exports: [pacs_service_1.PacsService, deidentification_service_1.DeidentificationService],
    })
], DicomModule);
//# sourceMappingURL=dicom.module.js.map